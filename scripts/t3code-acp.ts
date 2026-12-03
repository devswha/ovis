import { constants } from "node:fs";
import { open, realpath } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { createInterface } from "node:readline";
import { isRecord } from "../shared/harness-tool.ts";
import { endpoint, T3Error, T3Mcp } from "./t3code-mcp.ts";

const MODE = "approval-required";
const TICK_MS = 1_000;
const MAX_PAGES = 32;
const MAX_TEXT = 48_000;

type Json = Record<string, unknown>;
type Session = { readonly id: string; readonly url?: string };
type Turn = { runId: string | null; waiting: boolean; cancel: boolean; interrupt: Promise<void> | null };
type Reply = (message: Json) => void;

function requiredText(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 512) throw new T3Error("T3 returned an invalid identifier.");
  return value;
}

function deepLink(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 2048) return undefined;
  const url = URL.parse(value.match(/\]\(([^()\s]+)\)$/)?.[1] ?? value);
  if (url && (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) return url.href;
  return undefined;
}

async function bearer(path: string): Promise<string> {
  if (!isAbsolute(path)) throw new T3Error("OVIS_T3_BEARER_FILE must be an absolute path.");
  await using file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  const info = await file.stat();
  if (!info.isFile() || (info.mode & 0o777) !== 0o600 || info.size > 8192 || info.uid !== process.getuid?.()) {
    throw new T3Error("Use a regular bearer file owned by this user with mode 0600.");
  }
  const bytes = Buffer.alloc(8193);
  const { bytesRead } = await file.read(bytes);
  const token = bytes.subarray(0, bytesRead).toString("utf8").trim();
  if (bytesRead > 8192 || !/^[A-Za-z0-9._~+/-]+=*$/.test(token)) throw new T3Error("The T3 bearer file is invalid.");
  return token;
}

const itemList = (result: Json) => {
  if (!Array.isArray(result.items)) throw new T3Error("T3 returned an invalid transcript page.");
  return result.items.filter(isRecord);
};

/** A keeper owns one ACP process and one newly created T3 thread. */
export class T3Acp {
  private initialized = false;
  private opening = false;
  private session: Session | null = null;
  private turn: Turn | null = null;
  private uncertain = false;
  constructor(private readonly options: { projectId: string; mcp: T3Mcp; write: Reply }) {}

  private call(name: string, args: Json) { return this.options.mcp.call(name, args); }

  private async create(params: Json) {
    if (this.opening || this.session || this.uncertain) throw new T3Error("This bridge opens one session.");
    if (typeof params.cwd !== "string" || !isAbsolute(params.cwd)) throw new T3Error("An absolute session cwd is required.", -32602);
    this.opening = true;
    try {
      const project = await this.call("t3_project_read", { projectId: this.options.projectId });
      if (project.id !== this.options.projectId || typeof project.workspaceRoot !== "string" || !isAbsolute(project.workspaceRoot)
        || await realpath(params.cwd) !== await realpath(project.workspaceRoot)) {
        throw new T3Error("The registered T3 project does not match this session's cwd.");
      }
      this.uncertain = true;
      const result = await this.call("t3_thread_launch", {
        projectId: this.options.projectId, title: "Ovis child", runtimeMode: MODE, interactionMode: "default",
        workspaceStrategy: { type: "root" }, clientRequestId: crypto.randomUUID(),
      });
      const id = requiredText(result.threadId);
      const url = deepLink(result.link);
      const proof = await this.call("t3_thread_configure", { threadId: id });
      if (proof.threadId !== id || proof.runtimeMode !== MODE || result.projectId !== this.options.projectId || result.runId !== null) {
        throw new T3Error("T3 did not confirm an idle Supervised thread.");
      }
      this.session = { id, ...(url && { url }) };
      this.uncertain = false;
      return { sessionId: id, modes: { currentModeId: MODE, availableModes: [{ id: MODE, name: "Supervised" }] } };
    } finally {
      this.opening = false;
    }
  }

  private externalWait(session: Session, turn: Turn, waiting: boolean) {
    if (turn.waiting === waiting) return;
    turn.waiting = waiting;
    this.options.write({ jsonrpc: "2.0", method: waiting ? "_ovis/external_wait" : "_ovis/external_wait_end",
      params: { sessionId: session.id, ...(waiting && { reason: "approval", where: "T3 Code", ...(session.url && { url: session.url }) }) } });
  }

  private interrupt(session: Session, turn: Turn) {
    const runId = turn.runId;
    if (!turn.cancel || runId === null) return;
    turn.interrupt ??= this.call("t3_thread_interrupt", { threadId: session.id, runId, clientRequestId: crypto.randomUUID() }).then(() => {}, error => {
      if (!(error instanceof Error)) throw error;
      // No interrupt was confirmed; the prompt still waits for T3's own terminal outcome.
    });
  }

  private async replyText(session: Session, runId: string, after: number): Promise<string> {
    let start = after, text = "";
    for (let page = 0; page < MAX_PAGES; page++) {
      const result = await this.call("t3_thread_read", { threadId: session.id, afterPosition: start, limit: 16, maxCharsPerItem: 4000 });
      for (const item of itemList(result)) {
        if (item.sourceThreadId !== session.id || item.runId !== runId || item.type !== "assistant_message") continue;
        let part = typeof item.text === "string" ? item.text : "";
        let offset = item.nextTextOffset;
        for (let slice = 0; typeof offset === "number"; slice++) {
          if (slice >= MAX_PAGES || part.length + text.length > MAX_TEXT) throw new T3Error("T3 answer exceeds the bridge limit; read it in T3 Code.");
          const extra = await this.call("t3_thread_read", { threadId: session.id, itemId: requiredText(item.itemId), textOffset: offset, maxCharsPerItem: 4000 });
          const [next] = itemList(extra);
          if (!next || next.itemId !== item.itemId || next.sourceThreadId !== session.id || next.runId !== runId || typeof next.text !== "string") throw new T3Error("T3 answer changed while reading it.");
          part += next.text;
          offset = next.nextTextOffset;
        }
        if (part) text += (text ? "\n\n" : "") + part;
        if (text.length > MAX_TEXT) throw new T3Error("T3 answer exceeds the bridge limit; read it in T3 Code.");
      }
      if (result.hasMore === false) return text;
      if (typeof result.nextPosition !== "number" || result.nextPosition <= start) break;
      start = result.nextPosition;
    }
    throw new T3Error("Could not read the complete T3 answer; read it in T3 Code.");
  }

  private async prompt(session: Session, params: Json) {
    if (this.turn || this.uncertain) throw new T3Error("A T3 turn is pending or its delivery is uncertain.", -32005);
    if (!Array.isArray(params.prompt) || params.prompt.length === 0
      || !params.prompt.every(block => isRecord(block) && block.type === "text" && typeof block.text === "string")) {
      throw new T3Error("The T3 bridge takes only text prompts.", -32602);
    }
    const message = params.prompt.map(block => block.text).join("\n");
    if (!message.trim() || message.length > 120_000) throw new T3Error("The T3 prompt is empty or too long.", -32602);
    const turn: Turn = { runId: null, waiting: false, cancel: false, interrupt: null };
    this.turn = turn;
    try {
      const latest = await this.call("t3_thread_read", { threadId: session.id, limit: 1, maxCharsPerItem: 1 });
      if (!isRecord(latest.thread) || latest.thread.runtimeMode !== MODE || latest.thread.activeRunId !== null) throw new T3Error("The T3 thread is not idle in Supervised mode.");
      const [last] = itemList(latest);
      const after = typeof last?.position === "number" ? last.position : -1;
      if (turn.cancel) return { stopReason: "cancelled" };
      this.uncertain = true; // Do not send a second turn if T3 never confirms this one ended.
      const sent = await this.call("t3_thread_send", { threadId: session.id, message, mode: "queue", clientRequestId: crypto.randomUUID() });
      turn.runId = requiredText(sent.runId);
      this.interrupt(session, turn);
      for (;;) {
        const wait = await this.call("t3_thread_wait", { threadId: session.id, runId: turn.runId, timeoutMs: TICK_MS });
        if (wait.runId !== turn.runId) throw new T3Error("T3 replaced the original run; read the thread in T3 Code.");
        // Waiting includes both approvals and questions; both must be handled by a person in T3.
        this.externalWait(session, turn, wait.status === "waiting");
        if (wait.timedOut === true || wait.status === "waiting") continue;
        if (wait.timedOut !== false || !["completed", "cancelled", "interrupted", "failed", "rolled_back"].includes(String(wait.status))) {
          throw new T3Error("T3 did not report a terminal outcome.");
        }
        this.uncertain = false;
        if (wait.status === "cancelled" || wait.status === "interrupted") return { stopReason: "cancelled" };
        if (wait.status !== "completed") throw new T3Error("The T3 run failed; read the thread in T3 Code.");
        const text = await this.replyText(session, turn.runId, after);
        if (text) this.options.write({ jsonrpc: "2.0", method: "session/update", params: {
          sessionId: session.id, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } },
        } });
        return { stopReason: "end_turn" };
      }
    } finally {
      this.externalWait(session, turn, false);
      await turn.interrupt;
      this.turn = null;
    }
  }

  async receive(value: unknown): Promise<void> {
    if (!isRecord(value) || value.jsonrpc !== "2.0" || typeof value.method !== "string") return;
    const params = isRecord(value.params) ? value.params : {};
    const session = this.session;
    if (value.id === undefined) {
      if (value.method === "session/cancel" && session && params.sessionId === session.id && this.turn) {
        // T3 cannot atomically interrupt only if no human decision is pending.
        if (isRecord(params._meta) && params._meta.ovisParent === true) return;
        this.turn.cancel = true;
        this.interrupt(session, this.turn);
      }
      return;
    }
    if (typeof value.id !== "number" && typeof value.id !== "string") return;
    const reply = (body: Json) => this.options.write({ jsonrpc: "2.0", id: value.id, ...body });
    try {
      switch (value.method) {
        case "initialize":
          if (params.protocolVersion !== 1) throw new T3Error("This bridge speaks ACP v1.", -32602);
          this.initialized = true;
          reply({ result: { protocolVersion: 1, agentCapabilities: {}, authMethods: [], agentInfo: { name: "t3code", version: "1" },
            _meta: { ovisExternalApproval: true } } });
          return;
        case "session/new":
          if (!this.initialized) throw new T3Error("Initialize ACP before opening a session.");
          reply({ result: await this.create(params) });
          return;
        case "session/prompt":
          if (!session || params.sessionId !== session.id) throw new T3Error("Unknown T3 session.", -32602);
          reply({ result: await this.prompt(session, params) });
          return;
        default: throw new T3Error("Method not found.", -32601);
      }
    } catch (error) {
      reply({ error: error instanceof T3Error ? { code: error.code, message: error.message } : { code: -32603, message: "The T3 connection or local configuration failed." } });
    }
  }
}

if (import.meta.main) {
  const url = endpoint(process.env.OVIS_T3_MCP_URL ?? "");
  const projectId = requiredText(process.env.OVIS_T3_PROJECT_ID);
  const token = await bearer(process.env.OVIS_T3_BEARER_FILE ?? "");
  const bridge = new T3Acp({ projectId, mcp: new T3Mcp({ url, token, fetch }), write: message => console.log(JSON.stringify(message)) });
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    if (line.length > 256 * 1024) continue;
    let value: unknown;
    try { value = JSON.parse(line); }
    catch (error) { if (error instanceof SyntaxError) continue; throw error; }
    void bridge.receive(value);
  }
  // The keeper closed stdin; an HTTP wait must not hold the process open.
  process.exit(0);
}

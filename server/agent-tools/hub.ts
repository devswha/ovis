import { chmodSync, lstatSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { createServer, type Server, type Socket } from "node:net";
import { HubConnections } from "./connections.ts";
import { FAP_CONTRACT, HARNESS_LIMITS, LEGACY_CONTRACT, LEGACY_TOOL_SCHEMAS, TOOL_SCHEMAS, VIEW_VERBS, answer, harnessVerb, isRecord, isView, legacyVerb, refuse, type Contract, type HarnessToolSetting } from "../../shared/harness-tool.ts";
import { parseVersion } from "../../shared/agent-catalog.ts";
import { projectSafeCommand } from "../entries.ts";
import { coreConnection } from "../herdr-core/runtime.ts";
import { AcpStartFailed, AcpUnavailable, type AcpChildren } from "../acp/children.ts";
import { KeeperDisconnected, KeeperRequestError } from "../acp/client.ts";
import { harnessVersionExecutable, resolveHarness, type HarnessCommand } from "./harnesses.ts";
import { PANE_RUN, RunStore, type Run } from "./runs.ts";
import { Ledger, receiptOf, type ToolChild } from "./ledger.ts";
import { validArgs } from "./guards.ts";
import { fromLegacy, toLegacy, type FapCall } from "./verbs.ts";
import { ChildTurns, childRef, childState, delegatedMode } from "./turns.ts";
import { HarnessView, type ViewOptions } from "./view.ts";
import { provePane, socketPeer, stillIn, type PaneReader } from "./pane-proof.ts";
import { OVIS_AGENT_LAUNCH_LABEL } from "./launch.ts";

interface Options extends ViewOptions {
  readonly acp: AcpChildren;
  readonly dir: string;
  readonly setting: () => HarnessToolSetting;
  readonly paneRunEpoch?: () => string | null;
  readonly now?: () => number;
  readonly resolve?: (kind: string) => HarnessCommand | null;
  /** this PC's herdr-core panes; tests give their own */
  readonly panes?: PaneReader;
}
const PANE_CALL_FIELDS = new Set(["contract", "id", "principal", "pane_hint", "verb", "args"]);
const hcPanes: PaneReader = {
  list: async () => (await coreConnection().call("terminal.list", {})).terminals,
  get: address => coreConnection().call("terminal.get", { terminal: address }).catch(() => null),
};
export class AgentToolHub {
  readonly address: string;
  readonly runs: RunStore;
  private server: Server | null = null;
  private readonly connections = new HubConnections();
  private readonly ledger: Ledger;
  private readonly turns: ChildTurns;
  private readonly view: HarnessView;
  private readonly now: () => number;
  private readonly waits = new Map<string, number>();
  private readonly tails = new Map<string, Promise<unknown>>();
  private readonly off: () => void;
  private closed = false;
  constructor(private readonly options: Options) {
    this.address = join(options.dir, "hub.sock");
    this.runs = new RunStore(options.dir, options.paneRunEpoch);
    this.now = options.now ?? Date.now;
    this.ledger = new Ledger(options.dir);
    this.turns = new ChildTurns(this.ledger, options.acp, this.now);
    this.view = new HarnessView(options, options.acp, this.ledger);
    this.off = options.acp.onStatus(child => {
      const row = this.ledger.children.get(child.terminal);
      if (row?.id === child.id && (child.client.keeperGone || child.client.agentGone)) {
        this.runs.revoke(row.run);
        if (child.client.keeperGone) { this.turns.forget(child); return; }
      }
      this.turns.watch(child);
    });
    this.settingsChanged();
  }
  get setting() { return this.options.setting(); }
  private verbs(principal: { depth: number }, contract: Contract = FAP_CONTRACT): readonly string[] {
    const policy = this.setting;
    const all = Object.keys(contract === LEGACY_CONTRACT ? LEGACY_TOOL_SCHEMAS : TOOL_SCHEMAS);
    return policy.level === "off" ? [] : policy.level === "start" && policy.harnesses.length > 0 && principal.depth < policy.depth ? all : VIEW_VERBS;
  }
  /** One request of either contract as a fap/1 call, or null when its arguments are not valid. */
  private parse(contract: Contract, verb: unknown, args: unknown): FapCall | null {
    if (contract === LEGACY_CONTRACT) return legacyVerb(verb) && validArgs(LEGACY_TOOL_SCHEMAS[verb], args) ? fromLegacy(verb, args) : null;
    if (!harnessVerb(verb) || !validArgs(TOOL_SCHEMAS[verb], args)) return null;
    // send has two bodies, a task or an answer to the child's question; a key belongs to a task
    if (verb === "send" && ((args.task === undefined) === (args.answer === undefined) || args.answer !== undefined && args.key !== undefined)) return null;
    if (verb === "open" && args.wait_s !== undefined && args.task === undefined) return null;
    if (verb === "read" && (args.what === "transcript" || args.what === "screen") && (args.turn !== undefined || args.wait_s !== undefined)) return null;
    return { verb, args };
  }
  reconcileLaunches() { return this.ledger.reconcile(this.options.acp); }
  settingsChanged(): void {
    if (this.setting.level === "off") this.runs.revokeAll();
    else if (this.setting.level === "view") this.runs.clearPaneRuns();
  }
  /** Drops runs of panes that closed or changed root while Ovis was away. */
  async reconcilePanes(): Promise<void> {
    const before = this.runs.knownPaneRuns();
    this.runs.reconcilePanes(await (this.options.panes ?? hcPanes).list(), before);
  }
  listen(): void {
    if (this.server) return;
    if (process.platform === "win32" || Buffer.byteLength(this.address) > 100) throw new Error("Agent tool socket is not available at this path.");
    const existing = lstatSync(this.address, { throwIfNoEntry: false });
    if (existing) {
      if (!existing.isSocket() || existing.uid !== process.getuid?.()) throw new Error("Agent tool socket path is occupied.");
      rmSync(this.address);
    }
    const server = createServer(s => this.connections.receive(s, (body, signal, socket) => this.call(body, signal, socket)));
    server.on("error", () => console.warn("Agent tool socket unavailable."));
    const mask = process.umask(0o077);
    try { server.listen(this.address); chmodSync(this.address, 0o600); this.server = server; }
    finally { process.umask(mask); }
  }
  close(): void { this.closed = true; this.off(); this.connections.close(); this.turns.close(); this.server?.close(); this.server = null; }
  command(tokenFile: string) {
    const [command, ...args] = projectSafeCommand("agent-mcp");
    if (!command) throw new Error("Missing relay command.");
    return { name: "ovis-agent", command, args: [...args, "--socket", this.address, "--token-file", tokenFile], env: [] };
  }
  private async serial<T>(id: string, action: () => Promise<T>): Promise<T> {
    const prior = this.tails.get(id) ?? Promise.resolve();
    const next = prior.then(action, action);
    this.tails.set(id, next);
    try { return await next; } finally { if (this.tails.get(id) === next) this.tails.delete(id); }
  }
  private async call(input: unknown, signal: AbortSignal, socket: Socket): Promise<object> {
    if (!isRecord(input) || (input.contract !== FAP_CONTRACT && input.contract !== LEGACY_CONTRACT)) return refuse("unknown_contract", "Unknown contract.");
    const reply = await this.answerCall(input, input.contract, signal, socket);
    return input.contract === LEGACY_CONTRACT ? toLegacy(input.verb, reply) : reply;
  }
  private async answerCall(input: Record<string, unknown>, contract: Contract, signal: AbortSignal, socket: Socket): Promise<object> {
    if ("principal" in input || "pane_hint" in input) return this.paneCall(input, contract, signal, socket);
    const { token, verb, args } = input;
    const auth = () => !signal.aborted && !this.closed && this.setting.level !== "off" && typeof token === "string" ? this.runs.verify(token) : null;
    const deny = () => this.setting.level === "off" ? refuse("tools_off", "Agent tools are off.") : refuse("not_granted", "This run is not granted that operation.");
    const began = this.now();
    const run = auth();
    if (!run && verb === "scope" && !this.closed && this.setting.level !== "off" && typeof token === "string") {
      const reservation = this.runs.discovery(token);
      if (reservation) return answer("scope", { verbs: this.verbs(reservation, contract) });
    }
    if (!run) return deny();
    return this.act(run, auth, deny, contract, verb, args, signal, began);
  }
  /**
   * A call from a pane hc started, with no token: the kernel and hc say which pane (pane-proof.ts).
   * Nothing the caller sends names the pane, and HC_TERMINAL_ID (`pane_hint`) can only fail the proof.
   */
  private async paneCall(input: Record<string, unknown>, contract: Contract, signal: AbortSignal, socket: Socket): Promise<object> {
    const { verb, args, pane_hint: hint } = input;
    if (input.principal !== "pane" || Object.keys(input).some(k => !PANE_CALL_FIELDS.has(k)) || (hint !== undefined && (typeof hint !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(hint)))) return refuse("bad_request", "Invalid pane call.");
    if (verb !== "scope" && !this.parse(contract, verb, args)) return refuse("bad_request", "Invalid or unexpected argument.");
    if (this.closed) return refuse("unavailable", "The Ovis server did not answer.");
    if (this.setting.level === "off") return refuse("tools_off", "Agent tools are off.");
    if (this.setting.level !== "start") return refuse("not_granted", "Let agents call other agents is off in Ovis.");
    const began = this.now();
    const peer = socketPeer(socket);
    if (!peer) return refuse("not_granted", "This process could not be traced to a pane.");
    try {
      const before = this.runs.knownPaneRuns();
      const proof = await provePane(peer, hint, this.options.panes ?? hcPanes);
      if (!proof) return refuse("not_granted", "This process is not in one of this PC's herdr-core panes.");
      const { key, terminal } = proof;
      this.runs.reconcilePanes(proof.live, before);
      if (terminal.labels[OVIS_AGENT_LAUNCH_LABEL] || terminal.labels["ovis.acp"] || terminal.labels["ovis.run"]
        || this.options.acp.forPane(key.pane) || this.runs.tokenManaged(key.pane)) return refuse("not_granted", "This pane is managed by Ovis.");
      if (signal.aborted || this.closed || this.setting.level !== "start") return refuse("not_granted", "The grant changed.");
      const run = this.runs.bindPane(key);
      const auth = () => !signal.aborted && !this.closed && this.setting.level === "start" && stillIn(peer, key) && this.runs.hasPaneRun(run.id);
      return await this.act(run, auth, () => refuse("not_granted", "This pane's run has ended."), contract, verb, args, signal, began);
    } finally { peer.close(); }
  }
  private async act(run: Run, auth: () => unknown, deny: () => ReturnType<typeof refuse>, contract: Contract, verb: unknown, args: unknown, signal: AbortSignal, began: number): Promise<object> {
    if (!this.runs.takeCall(run.id, this.now())) return refuse("rate_limited", "Too many calls in the past minute.");
    if (verb === "scope") {
      const verbs = this.verbs(run, contract), close = contract === LEGACY_CONTRACT ? "stop" : "close";
      const ownsChild = !verbs.includes(close) && [...this.ledger.children.values()].some(row => row.starter === run.id);
      return answer("scope", { verbs: ownsChild ? [...verbs, close] : verbs });
    }
    if (!(contract === LEGACY_CONTRACT ? legacyVerb(verb) : harnessVerb(verb))) return refuse("bad_request", "Unknown verb.");
    // a parent may still end what it started after its grant shrinks
    if (!isView(String(verb)) && !["stop", "close", "interrupt"].includes(String(verb)) && this.setting.level !== "start") return deny();
    const call = this.parse(contract, verb, args);
    if (!call) return refuse("bad_request", "Invalid or unexpected argument.");
    return this.perform(run, auth, deny, call, signal, began);
  }
  private async perform(run: Run, auth: () => unknown, deny: () => ReturnType<typeof refuse>, call: FapCall, signal: AbortSignal, began: number): Promise<object> {
    const { verb, args } = call;
    const drives = () => this.verbs(run).includes("open");
    // a wait or a turn's result is the owner's read of its own child; a plain read views any agent pane
    const ownerRead = verb === "read" && (call.legacy === "wait" || call.legacy === "result" || !call.legacy && (args.wait_s !== undefined || args.turn !== undefined));
    const privilegedRead = verb === "read" && (args.what === "result" || args.what === "screen" || ownerRead);
    if (privilegedRead && !drives()) return deny();
    if (isView(verb) && !ownerRead) {
      const result = await this.view.query(verb, args, this.turns, run.id);
      return auth() && (!privilegedRead || drives()) ? result : deny();
    }
    const allowed = () => !!auth() && (verb === "close" || verb === "interrupt" || drives());
    const session = String(args.session ?? "");
    if (verb === "open") {
      if (run.depth < this.setting.depth && !this.setting.harnesses.includes(String(args.harness))) return refuse("not_granted", "This harness was not enabled.");
      if (!allowed()) return refuse("depth_exceeded", "This run is at its depth limit.");
      if (args.wire !== undefined && args.wire !== "acp") return refuse("unsupported", `The ${String(args.wire)} wire is not available here: open the agent in a terminal instead.`);
      if (args.place !== undefined && !(isRecord(args.place) && args.place.in === "parent")) return refuse("unsupported", "An ACP child shows under its parent's tab; it cannot be placed elsewhere.");
      const started = await this.serial(run.id, async () => {
        if (!allowed()) return deny();
        return this.start(run, args, allowed);
      });
      if (args.wait_s === undefined || !("session" in started) || started.kind !== "session" || "send_error" in started || !started.sent) return started;
      const ref = started.session;
      const remaining = Math.max(0, HARNESS_LIMITS.wait_seconds - (this.now() - began) / 1000);
      const turnId = started.sent.turn_id;
      const waiting = await this.wait(run, ref.address, turnId, Math.min(Number(args.wait_s), remaining), signal);
      if (!allowed()) return deny();
      if (!("state" in waiting)) return waiting;
      const child = this.options.acp.forPane(ref.address), row = this.ledger.children.get(ref.address);
      const result = child && row && waiting.state.state === "done" ? this.turns.result(child, row, turnId) : null;
      const payload = result?.kind === "result" ? (({ contract: _contract, kind: _kind, session: _session, ...body }) => body)(result) : null;
      return { ...started, state: waiting.state, ...(payload && { result: payload }) };
    }
    if (session === run.self) return refuse("self_target", "A run cannot target itself.");
    if (this.runs.ancestors(run).includes(session)) return refuse("ancestor_target", "A run cannot target an ancestor.");
    if (!allowed()) return deny();
    const row = this.ledger.children.get(session);
    if (!row) return refuse("unknown_session", "Unknown session.");
    if (row.starter !== run.id) return refuse("not_owner", "Not your child.");
    const child = this.options.acp.forPane(session);
    if (!child || child.id !== row.id) return refuse("unknown_session", "The child has ended.");
    await child.client.ready(signal);
    if (!allowed()) return deny();
    this.turns.watch(child);
    if (verb === "read") {
      if (args.what === "state" || args.wait_s !== undefined) {
        const waited = await this.wait(run, session, args.turn, Number(args.wait_s ?? 0), signal);
        if (!allowed()) return deny();
        if (args.what === "state" || !("state" in waited)) return waited;
      }
      return this.turns.result(child, row, args.turn);
    }
    if (verb === "interrupt") return refuse("unsupported", "Interrupting a child's turn is not available yet: a person can stop it in Ovis.");
    return this.serial(run.id, async () => {
      if (!allowed()) return deny();
      if (this.options.acp.forPane(session) !== child) return refuse("unknown_session", "The child has ended.");
      if (verb === "send") return isRecord(args.answer) ? this.turns.answerQuestion(child, row, args.answer) : this.turns.send(child, row, args);
      if (row.held || child.client.terminalReady) return refuse("taken_over", "A person holds this session.");
      try {
        const receipt = await child.client.request("_keeper/tool_stop", {}, signal);
        if (!isRecord(receipt) || receipt.stopping !== true) return refuse("unavailable", "Keeper did not confirm stop.");
      } catch (error) {
        if (error instanceof KeeperRequestError && error.code === -32002) return refuse("taken_over", "A person holds this child.");
        throw error;
      }
      await this.options.acp.stop(row.id);
      const record = this.ledger.audit(row, "close", null);
      this.turns.forget(child);
      this.ledger.children.delete(session); this.ledger.save(); this.runs.revoke(row.run);
      return answer("closed", { session, closed: true, receipt: receiptOf(record, "close", null, false, "confirmed") });
    });
  }
  private async wait(run: Run, session: string, turn: unknown, seconds: number, signal: AbortSignal) {
    const row = this.ledger.children.get(session), child = this.options.acp.forPane(session);
    if (!row || !child || row.id !== child.id) return refuse("unknown_session", "The child has ended.");
    if (turn && turn !== `${row.id}.${row.turns.at(-1)?.n}`) {
      const old = row.turns.find(t => `${row.id}.${t.n}` === turn);
      return old?.end ? answer("state", { session, state: { state: "done", turn: old.n } }) : refuse("unknown_session", "Unknown turn.");
    }
    const n = this.waits.get(run.id) ?? 0;
    if (n >= 8) return refuse("rate_limited", "Too many open waits.");
    this.waits.set(run.id, n + 1);
    try { return await this.turns.wait(child, row, seconds * 1000, signal); }
    finally { this.waits.set(run.id, (this.waits.get(run.id) ?? 1) - 1); }
  }
  private async start(run: Run, args: Record<string, unknown>, allowed: () => boolean) {
    const kind = String(args.harness);
    if (args.on !== undefined && args.on !== "local") return refuse("approval_required", "Starting on another machine needs a person's approval and is not supported yet.");
    if (!this.setting.harnesses.includes(kind)) return refuse("not_granted", "This harness was not enabled.");
    if (run.depth >= this.setting.depth) return refuse("depth_exceeded", "This run is at its depth limit.");
    const expired = () => run.started_by !== null && this.now() - (this.ledger.children.get(run.self)?.created ?? run.created_ms) >= HARNESS_LIMITS.child_minutes * 60_000;
    if (expired()) return refuse("time_limit", "This child no longer starts new work.");
    const own = [...this.ledger.children.values()].filter(r => r.starter === run.id && this.options.acp.forPane(r.terminal)?.id === r.id);
    const used = typeof args.key === "string" ? this.runs.previousStart(run.id, args.key) : undefined;
    if (used) {
      const row = own.find(r => r.run === used), child = row ? this.options.acp.forPane(row.terminal) : null;
      if (row && child) {
        const initial = row.turns[0];
        const sent = initial?.key === args.key && initial?.seq != null ? { accepted: true, turn_id: `${row.id}.${initial.n}`, key: args.key, duplicate: true } : null;
        return answer("session", { session: childRef(row, child), state: childState(child, row), sent, ...(args.task && !sent ? { send_error: refuse("unavailable","No confirmed initial prompt receipt.").error } : {}) });
      }
      return refuse("unknown_session", "This key named a child that is no longer available.");
    }
    const command = (this.options.resolve ?? resolveHarness)(kind);
    if (!command) return refuse("start_failed", "This harness has no supported ACP adapter.");
    const cwd = typeof args.cwd === "string" ? args.cwd : (await coreConnection().call("terminal.get", { terminal: run.self })).cwd;
    if (!statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) return refuse("bad_request", "The folder does not exist.");
    const key = this.runs.reserve(run.depth + 1);
    const launch = { ...command, cwd, env: { ...command.env, OVIS_AGENT_SOCKET: this.address, OVIS_AGENT_TOKEN_FILE: key.tokenFile } };
    try {
      const executable = harnessVersionExecutable(kind, command);
      const output = executable === undefined ? null : await this.options.acp.versionOutput(executable, launch);
      if (!allowed() || !this.setting.harnesses.includes(kind) || run.depth >= this.setting.depth) { key.cancel(); return refuse("not_granted", "The grant changed."); }
      if (expired()) { key.cancel(); return refuse("time_limit", "This child no longer starts new work."); }
      const version = output === null ? undefined : parseVersion(output, "reported") ?? undefined;
      const intent = { run: key.id, parent: run.self, starter: run.id, harness: kind, version, created: this.now(), drive: "acp" as const, principal: run.harness === PANE_RUN ? "pane" as const : "agent" as const };
      if (typeof args.key === "string") this.runs.rememberStart(run.id, args.key, key.id);
      this.ledger.begin(intent);
      const child = await this.options.acp.start({ ...launch, harness: kind, parentPane: run.self, runId: key.id, mcpServers: [this.command(key.tokenFile)], askEveryTime: true });
      this.view.signInNeeded.delete(kind);
      const modeSet = command.setMode === undefined || await child.client.request("session/set_mode", { sessionId: child.client.session, modeId: command.setMode }, AbortSignal.timeout(5000))
        .then(() => true, (error: unknown) => {
          if (error instanceof KeeperRequestError || error instanceof KeeperDisconnected) return false;
          throw error;
        });
      const startMode = modeSet ? delegatedMode(kind, child.client) : null;
      const permitted = startMode !== null && await child.client.request("_keeper/tool_check",
        { sessionId: child.client.session, expectedMode: startMode }, AbortSignal.timeout(5000)).catch((error: unknown) => {
        if (error instanceof KeeperRequestError || error instanceof KeeperDisconnected) return false;
        throw error;
      });
      if (permitted !== true || delegatedMode(kind, child.client) !== startMode) {
        key.cancel();
        await this.options.acp.stop(child.id);
        this.ledger.finish(key.id);
        this.runs.forgetFailedStart(run.id, key.id);
        return refuse("not_granted", "The child's starting permissions could not be confirmed.");
      }
      const row: ToolChild = { ...intent, id: child.id, terminal: child.terminal, created: this.now(), held: false, turns: [] };
      this.ledger.children.set(child.terminal, row); this.ledger.save();
      const receipt = receiptOf(this.ledger.audit(row, "open", null), "open", typeof args.key === "string" ? args.key : null, false, "confirmed");
      this.turns.watch(child);
      this.ledger.finish(key.id);
      if (!allowed() || !this.setting.harnesses.includes(kind) || run.depth >= this.setting.depth) { key.cancel(); return refuse("not_granted", "The grant changed while starting."); }
      key.bind({ self: child.terminal, depth: run.depth + 1, root: run.root, harness: kind, started_by: run.id });
      const accepted = args.task ? await this.turns.send(child, row, args) : null;
      if (accepted?.kind === "refusal") return answer("session", { session: childRef(row, child), state: childState(child, row), sent: null, send_error: accepted.error, receipt });
      const sent = accepted ? { accepted: true, turn_id: accepted.turn_id, key: accepted.key, duplicate: accepted.duplicate } : null;
      return answer("session", { session: childRef(row, child), state: childState(child, row), sent, receipt });
    } catch (error) {
      if (error instanceof AcpStartFailed && error.agentCode === -32000) this.view.signInNeeded.add(kind);
      const live = await this.options.acp.terminals().catch(() => null);
      if (live && !live.some(t => t.state === "live" && t.labels["ovis.run"] === key.id)) {
        this.ledger.finish(key.id);
        if (error instanceof AcpStartFailed || error instanceof AcpUnavailable) this.runs.forgetFailedStart(run.id, key.id);
      }
      key.cancel(); return refuse("start_failed", "The harness did not open an ACP session.");
    }
  }
}

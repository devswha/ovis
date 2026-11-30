import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readlinkSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { stat } from "node:fs/promises";

import type { ConversationMetadata, ConversationPart, ConversationTurn, HerdrPane } from "../shared/protocol.ts";
import { agentGet, paneProcessInfo } from "./herdr/client.ts";
import { envEntry, psEnvironmentLine, readLinuxEnviron } from "./process-env.ts";
import { answerVersion, ConversationNotStarted, ConversationUnavailable, type ConversationPage, HistoryChanged, type RecognizedConversation, TRANSCRIPT_WINDOW_BYTES } from "./conversation-shared.ts";
import type { HermesMessage } from "./dialogs/hermes-record.ts";
import { readSqliteSnapshot, SnapshotUnavailable } from "./sqlite-snapshot.ts";
import { FileBusyError, fileTask } from "./file-pool.ts";
import { toolSummary } from "./transcript-records.ts";
import { TOOL_OUTPUT_CHARS, trimOutput } from "./tool-output.ts";
import { darwinTerminal } from "./darwin-process.ts";
import { processStartedAt } from "./process-start.ts";
import { hermesSkillPrompt } from "./skill-activity.ts";
import { hermesHome } from "./hermes-home.ts";
import { userHome } from "./user-home.ts";
import { isHermesInstalledLauncher } from "./agent-identity.ts";

export interface HermesMessageRow {
  id: number;
  role: string;
  content: string | null;
  tool_call_id: string | null;
  tool_calls: string | null;
  tool_calls_bytes?: number | null;
  tool_name: string | null;
  reasoning: string | null;
  timestamp: number;
  output_size?: number | null;
  content_bytes?: number | null;
  reasoning_chars?: number | null;
  /** the provider's reason the row ended (`stop` for a turn's answer); absent where the store records none */
  finish_reason?: string | null;
  /** 0 for a row compaction or a rewind took out of the conversation, kept for its history */
  active?: number;
  /** 1 for the summary compaction wrote (`_compressed_summary`) */
  summary?: number;
  /** `failed_turn`, `hidden`, … for a row Hermes shows otherwise than as a reply */
  display_kind?: string | null;
}

function clipOversizedNonTool(content: string, maxBytes: number): string {
  const suffix = "\n… trimmed";
  const suffixBytes = Buffer.byteLength(suffix, "utf8");
  const budget = Math.max(0, maxBytes - suffixBytes);
  const buf = Buffer.from(content, "utf8");
  if (buf.length <= maxBytes) return content;
  return `${buf.subarray(0, budget).toString("utf8")}${suffix}`;
}

function parseTimestamp(ts: unknown): string | null {
  if (typeof ts !== "number" || !Number.isFinite(ts) || ts <= 0) return null;
  try {
    const d = new Date(ts * 1000);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  } catch {
    return null;
  }
}

function parseToolInput(rawArgs: unknown): { inputStr: string; inputObj: Record<string, unknown> } {
  if (rawArgs === null) return { inputStr: "null", inputObj: {} };
  if (rawArgs === undefined) return { inputStr: "", inputObj: {} };
  if (typeof rawArgs === "string") {
    let inputObj: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(rawArgs) as unknown;
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        inputObj = parsed as Record<string, unknown>;
      }
    } catch {}
    return { inputStr: rawArgs, inputObj };
  }
  if (typeof rawArgs === "object") {
    if (!Array.isArray(rawArgs)) {
      return { inputStr: JSON.stringify(rawArgs), inputObj: rawArgs as Record<string, unknown> };
    }
    return { inputStr: JSON.stringify(rawArgs), inputObj: {} };
  }
  return { inputStr: String(rawArgs), inputObj: {} };
}

/** Uses HERMES_HOME when set, otherwise Hermes's own default for this platform (hermes-home.ts). */
export function defaultHermesHome(home = userHome(), env: Record<string, string | undefined> = process.env, platform: NodeJS.Platform = process.platform): string {
  return hermesHome(home, env, platform);
}

export function hermesDbPath(hermesHome = defaultHermesHome()): string {
  return join(hermesHome, "state.db");
}

const processHomes = new Map<string, { home: string | null; at: number }>();
const PROCESS_HOME_TTL_MS = 30_000;

/** The HERMES_HOME in one macOS `ps -E -o command=` line. */
export function hermesHomeInPsLine(text: string): string | null {
  return [...text.matchAll(/(?:^|\s)HERMES_HOME=(.*?)(?=\s+[A-Za-z_][A-Za-z0-9_]*=|\s*$)/g)].at(-1)?.[1] || null;
}

/** The HERMES_HOME a process started with, cached because a process's environment does not change. */
export async function processHermesHome(pid: number, argv: readonly string[] = []): Promise<string | null> {
  const key = `${pid}\0${argv.join("\0")}`;
  const known = processHomes.get(key);
  if (known && Date.now() - known.at < PROCESS_HOME_TTL_MS) return known.home;
  let home: string | null = null;
  try {
    if (process.platform === "linux") {
      const entries = await readLinuxEnviron(pid);
      home = entries ? envEntry(entries, "HERMES_HOME") : null;
    } else if (process.platform === "darwin") {
      home = hermesHomeInPsLine((await psEnvironmentLine(pid)) ?? "");
    }
    if (home === null || !isAbsolute(home) || !(await stat(home)).isDirectory()) home = null;
  } catch { home = null; }
  processHomes.delete(key);
  processHomes.set(key, { home, at: Date.now() });
  if (processHomes.size > 256) processHomes.delete(processHomes.keys().next().value!);
  return home;
}

/** Recognizes the Hermes executable, including its installed Python launcher and entry script. */
export function isHermesProcess(entry: { name?: string | null; argv0?: string | null; argv?: readonly string[] | null }): boolean {
  const binary = (entry.name ?? entry.argv0 ?? entry.argv?.[0] ?? "").toLowerCase();
  if (binary === "hermes" || binary === "hermes.exe" || binary.endsWith("/hermes") || binary.endsWith("\\hermes.exe")) return true;
  if (isHermesInstalledLauncher(entry.argv ?? [])) return true;
  if (entry.argv && entry.argv.length > 1) {
    const first = (entry.argv[0] ?? "").toLowerCase();
    if (first.includes("python") || first.endsWith("py")) {
      return entry.argv.slice(1).some((arg) => {
        const lower = arg.toLowerCase();
        return lower === "hermes" || lower === "hermes.exe" || lower.endsWith("/hermes") || lower.endsWith("\\hermes.exe");
      });
    }
  }
  return false;
}

/** Resolves process terminal identity to Hermes breadcrumb filename convention. */
export function hermesTerminalId(pid: number): string | null {
  return hermesTerminal(pid)?.id ?? null;
}

/** hermesTerminalId with the start of the process it names; on macOS both come from one kernel record. */
function hermesTerminal(pid: number): { id: string; startedAt: number | null } | null {
  if (!Number.isSafeInteger(pid) || pid <= 0) return null;
  try {
    if (process.platform === "linux") {
      const tty = readlinkSync(`/proc/${pid}/fd/0`);
      if (!/^\/dev\/(?:pts\/\d+|tty[\w-]+)$/.test(tty)) return null;
      return { id: `tty-${tty.slice(1).replaceAll("/", "-")}`, startedAt: processStartedAt(pid) };
    }
    if (process.platform === "darwin") {
      // the kernel's record, as `ps -o tty=` read it, without a child process that holds the event loop
      const record = darwinTerminal(pid);
      if (!record) return null;
      const device = record.tty.startsWith("ttys") ? `dev-${record.tty}` : record.tty;
      return { id: `tty-${device.replaceAll("/", "-")}`, startedAt: record.startedAt };
    }
  } catch {}
  return null;
}

/** Reads a breadcrumb written during this Hermes process's lifetime for the same canonical cwd. */
export function hermesBreadcrumbSession(home: string, terminalId: string, cwd: string, startedAt: number): string | null {
  if (!Number.isFinite(startedAt)) return null;
  try {
    const marker = join(home, "terminal-sessions", terminalId);
    const markerStat = statSync(marker);
    if (!markerStat.isFile() || markerStat.size > 8192) return null;
    const data = JSON.parse(readFileSync(marker, "utf8")) as { session_id?: unknown; cwd?: unknown; ts?: unknown };
    if (typeof data.session_id !== "string" || data.session_id.trim().length === 0) return null;
    if (typeof data.cwd !== "string" || realpathSync(data.cwd) !== realpathSync(cwd)) return null;
    if (typeof data.ts !== "number" || !Number.isFinite(data.ts) || data.ts * 1000 < startedAt - 1000) return null;
    return data.session_id;
  } catch {
    return null;
  }
}

export async function hermesTranscriptForPane(
  pane: HerdrPane,
  cwd: string,
  configuredHome?: string,
): Promise<{ sessionId: string; dbPath: string }> {
  const paneId = pane.pane_id;
  let sessionId = typeof pane.agent_session?.value === "string" && pane.agent_session.value.length > 0
    ? pane.agent_session.value
    : null;

  if (sessionId === null) {
    const agent = await agentGet(paneId).catch(() => null);
    if (typeof agent?.agent_session?.value === "string" && agent.agent_session.value.length > 0) {
      sessionId = agent.agent_session.value;
    }
  }

  let hermesProcess: { pid: number; name?: string | null; argv0?: string | null; argv?: string[] | null } | undefined;
  if (configuredHome === undefined || sessionId === null) {
    const processInfo = await paneProcessInfo(paneId).catch(() => undefined);
    hermesProcess = (processInfo?.foreground_processes ?? []).find(isHermesProcess);
  }

  const processHome = configuredHome === undefined && hermesProcess !== undefined
    ? await processHermesHome(hermesProcess.pid, hermesProcess.argv ?? [])
    : null;
  const hermesHome = configuredHome ?? processHome ?? defaultHermesHome();

  if (sessionId === null && hermesProcess !== undefined) {
    const terminal = hermesTerminal(hermesProcess.pid);
    if (terminal !== null && terminal.startedAt !== null) {
      sessionId = hermesBreadcrumbSession(hermesHome, terminal.id, cwd, terminal.startedAt);
    }
  }

  if (sessionId === null) throw new ConversationUnavailable("no_session_path");
  const dbPath = hermesDbPath(hermesHome);
  if (!existsSync(dbPath)) throw new ConversationUnavailable("transcript_missing");
  return { sessionId, dbPath };
}

const hermesCache = new Map<string, {
  signature: string;
  turns: ConversationTurn[];
}>();

export function forgetHermesTranscriptState(path?: string): void {
  if (path === undefined) {
    hermesCache.clear();
    processHomes.clear();
    return;
  }
  for (const key of [...hermesCache.keys()]) {
    if (key.startsWith(`${path}\0`)) hermesCache.delete(key);
  }
}

const PAGE_SIZE = 100;
const BOUNDARY_TOOL_CALLS_BYTES = 64 * 1024;
const PAGE_TOOL_CALLS_BYTES = 4 * 1024 * 1024;
function reasoningChars(): number {
  return Math.floor((TRANSCRIPT_WINDOW_BYTES - Buffer.byteLength("\n… trimmed", "utf8")) / 4);
}

export function hermesTranscriptIdentity(dbPath: string, startedAt: number | string = ""): string | null {
  try {
    const stat = statSync(dbPath);
    return createHash("sha256").update(`${stat.dev}:${stat.ino}:${stat.birthtimeMs}:${startedAt}`).digest("base64url").slice(0, 16);
  } catch {
    return null;
  }
}

export function hermesOutputRef(identity: string, callId: string): string {
  return `${identity}:${callId}`;
}

export function parseHermesOutputRef(ref: string): { identity: string; callId: string } | null {
  const colon = ref.indexOf(":");
  if (colon <= 0 || colon === ref.length - 1) return null;
  const identity = ref.slice(0, colon);
  const callId = ref.slice(colon + 1);
  if (identity.length !== 16 || callId.length === 0 || callId.length > 120) return null;
  return { identity, callId };
}

const TERMINAL_TOOLS = new Set(["bash", "terminal", "sh", "exec", "execute_command", "shell"]);

export function isTerminalTool(name?: string | null): boolean {
  return typeof name === "string" && TERMINAL_TOOLS.has(name.toLowerCase());
}

export function decodeTerminalEnvelope(raw: string): { output: string; failed: boolean } | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj["output"] !== "string") return null;
    let failed = false;
    const exitCode = obj["exit_code"];
    if (typeof exitCode === "number" && Number.isFinite(exitCode) && exitCode !== 0) {
      failed = true;
    }
    const err = obj["error"];
    if (typeof err === "string" && err.trim().length > 0) {
      failed = true;
    }
    return { output: obj["output"], failed };
  } catch {
    return null;
  }
}

/**
 * What a result row says, as the list and the full-output read both show it: a terminal call's envelope
 * (`{"output", "exit_code", "error"}`) as its output, anything else as written.
 */
function hermesToolResult(name: string, raw: string): { output: string; failed: boolean } {
  const decoded = isTerminalTool(name) ? decodeTerminalEnvelope(raw) : null;
  return decoded ?? { output: raw, failed: /^(?:error|failed|exception)\b/i.test(raw.trim()) };
}

/**
 * The result of call `index` in a whole batch's one row (`{"results": [{index, name, response | error}]}`,
 * Hermes tools/connectors/dispatch.py); null when the row holds no such entry.
 */
function batchEntryResult(raw: string, index: number): { output: string; failed: boolean } | null {
  try {
    const parsed = JSON.parse(raw) as { results?: unknown };
    if (!Array.isArray(parsed.results)) return null;
    const entry = parsed.results.find((item): item is Record<string, unknown> => typeof item === "object" && item !== null && (item as { index?: unknown }).index === index);
    if (entry === undefined) return null;
    if ("error" in entry) return { output: typeof entry["error"] === "string" ? entry["error"] : JSON.stringify(entry["error"]), failed: true };
    const response = entry["response"];
    return { output: typeof response === "string" ? response : JSON.stringify(response ?? null), failed: false };
  } catch { return null; }
}

/**
 * The calls inside a batched `tool_call` (`{"calls": [{"name": "todo_list", "arguments": {…}}]}`), Hermes' bridge to
 * the tools it loads when called (tools/tool_search.py); null when the input does not hold them (cut short, or another
 * shape), so the call shows as the `tool_call` it is.
 */
function batchedCalls(input: Record<string, unknown>): { name: string; input: string; obj: Record<string, unknown> }[] | null {
  const list = input["calls"];
  if (!Array.isArray(list) || list.length === 0) return null;
  const calls: { name: string; input: string; obj: Record<string, unknown> }[] = [];
  for (const entry of list) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return null;
    const call = entry as Record<string, unknown>;
    if (typeof call["name"] !== "string" || call["name"] === "") return null;
    const { inputStr, inputObj } = parseToolInput(call["arguments"]);
    calls.push({ name: call["name"], input: inputStr, obj: inputObj });
  }
  return calls;
}

export function hermesToolSummary(name: string, input: Record<string, unknown>): string {
  if (typeof input["code"] === "string") {
    const firstLine = input["code"].split("\n").map(l => l.trim()).find(l => l.length > 0);
    if (firstLine) return firstLine.slice(0, 120);
  }
  return toolSummary(name, input);
}

/** Reads a bounded tool result by call ID from the selected session and transcript generation only. */
export function hermesToolOutput(sessionId: string, dbPath: string, ref: string, maxChars: number): string | null {
  const parsed = parseHermesOutputRef(ref);
  if (!parsed) return null;
  let db: Database;
  try { db = new Database(dbPath, { readonly: true, create: false }); }
  catch { return null; }
  try {
    const sessionRow = db.query<{ started_at: number | null }, [string]>(
      "SELECT started_at FROM sessions WHERE id = ?",
    ).get(sessionId);
    const currentIdentity = hermesTranscriptIdentity(dbPath, sessionRow?.started_at ?? "");
    if (!currentIdentity || currentIdentity !== parsed.identity) return null;

    const row = db.query<{ content: string | null; tool_name: string | null }, [number, string, string]>(
      `SELECT substr(content, 1, ?) AS content, tool_name FROM messages
       WHERE session_id = ? AND role = 'tool' AND tool_call_id = ? AND (active = 1 OR compacted = 1)
       ORDER BY id DESC LIMIT 1`,
    ).get(maxChars, sessionId, parsed.callId);
    if (!row?.content) return row?.content ?? null;
    return hermesToolResult(row.tool_name ?? "", row.content).output.slice(0, maxChars);
  } catch {
    return null;
  } finally {
    try { db.close(); } catch {}
  }
}

function toolGroupEnd(rows: readonly Pick<HermesMessageRow, "role" | "tool_call_id" | "tool_calls">[], start: number): number {
  const call = rows[start];
  if (call?.role !== "assistant" || !call.tool_calls) return start;
  try {
    const parsed = JSON.parse(call.tool_calls) as unknown;
    if (!Array.isArray(parsed)) return start;
    const callIds = new Set<string>();
    for (const item of parsed) {
      if (typeof item !== "object" || item === null) continue;
      const value = item as { id?: unknown; tool_call_id?: unknown };
      const id = String(value.id ?? value.tool_call_id ?? "");
      if (id) callIds.add(id);
    }
    let end = start + 1;
    while (end < rows.length && rows[end]!.role === "tool" && callIds.has(rows[end]!.tool_call_id ?? "")) end++;
    return end > start + 1 ? end : start;
  } catch {
    return start;
  }
}

/**
 * The columns a page reads beyond the ones every Hermes store has: how a row ended (`finish_reason`), whether it is
 * compaction's summary (`_compressed_summary`) and how Hermes shows it (`display_kind`), each where this store has it.
 */
function rowFacts(db: Database): string {
  const columns = new Set(db.query<{ name: string }, []>("SELECT name FROM pragma_table_info('messages')").all().map((column) => column.name));
  return [
    "active",
    ...(columns.has("finish_reason") ? ["finish_reason"] : []),
    ...(columns.has("_compressed_summary") ? ["_compressed_summary AS summary"] : []),
    ...(columns.has("display_kind") ? ["display_kind"] : []),
  ].map((column) => `, ${column}`).join("");
}

function hermesRowsBefore(db: Database, sessionId: string, before: number, floor: number): HermesMessageRow[] {
  const boundary = db.query<Pick<HermesMessageRow, "id" | "role" | "tool_call_id" | "tool_calls"> & { text_bytes: number }, [number, number, string, number, number, number]>(
    `SELECT id, role, tool_call_id,
       CASE WHEN length(CAST(tool_calls AS BLOB)) <= ? THEN tool_calls ELSE NULL END AS tool_calls,
       COALESCE(
         CASE
           WHEN role = 'tool' THEN length(CAST(substr(content, 1, ?) AS BLOB))
           ELSE length(CAST(content AS BLOB))
         END,
         0
       ) + COALESCE(length(CAST(tool_calls AS BLOB)), 0) + COALESCE(length(CAST(reasoning AS BLOB)), 0) + COALESCE(length(CAST(role AS BLOB)), 0) + COALESCE(length(CAST(tool_name AS BLOB)), 0) + COALESCE(length(CAST(tool_call_id AS BLOB)), 0) AS text_bytes
     FROM messages
     WHERE session_id = ? AND (active = 1 OR compacted = 1) AND id >= ? AND id < ?
     ORDER BY id DESC LIMIT ?`,
  ).all(BOUNDARY_TOOL_CALLS_BYTES, TOOL_OUTPUT_CHARS, sessionId, floor, before, PAGE_SIZE * 2);
  boundary.reverse();

  let accumulatedBytes = 0;
  let rowCount = 0;
  let selected = boundary.length;
  for (let i = boundary.length - 1; i >= 0; i--) {
    const row = boundary[i]!;
    const rowBytes = row.text_bytes;
    if (rowCount === 0) {
      selected = i;
      rowCount = 1;
      accumulatedBytes = Math.min(rowBytes, TRANSCRIPT_WINDOW_BYTES);
      if (accumulatedBytes >= TRANSCRIPT_WINDOW_BYTES) break;
    } else {
      if (rowCount >= PAGE_SIZE || accumulatedBytes + rowBytes > TRANSCRIPT_WINDOW_BYTES) break;
      selected = i;
      rowCount++;
      accumulatedBytes += rowBytes;
    }
  }

  for (let candidate = Math.max(0, selected - PAGE_SIZE); candidate < selected; candidate++) {
    const end = toolGroupEnd(boundary, candidate);
    if (end > selected && end < boundary.length && end - candidate <= PAGE_SIZE) {
      let groupBytes = 0;
      for (let k = candidate; k < end; k++) groupBytes += boundary[k]!.text_bytes;
      if (groupBytes <= TRANSCRIPT_WINDOW_BYTES) {
        selected = end;
        break;
      }
    }
  }

  const start = boundary[selected]?.id ?? before;
  const rows = db.query<HermesMessageRow, [number, number, number, number, string, number, number, number]>(
    `SELECT id, role,
       CASE WHEN role = 'tool' THEN substr(content, 1, ?) ELSE substr(content, 1, ?) END AS content,
       tool_call_id, CASE WHEN length(CAST(tool_calls AS BLOB)) <= ? THEN tool_calls ELSE NULL END AS tool_calls,
       length(CAST(tool_calls AS BLOB)) AS tool_calls_bytes,
       tool_name, substr(reasoning, 1, ?) AS reasoning, length(reasoning) AS reasoning_chars, timestamp,
       CASE WHEN role = 'tool' THEN length(content) ELSE NULL END AS output_size,
       CASE WHEN role != 'tool' THEN length(CAST(content AS BLOB)) ELSE NULL END AS content_bytes${rowFacts(db)}
     FROM messages
     WHERE session_id = ? AND (active = 1 OR compacted = 1) AND id >= ? AND id < ?
     ORDER BY id ASC LIMIT ?`,
  ).all(TOOL_OUTPUT_CHARS, TRANSCRIPT_WINDOW_BYTES + 1, PAGE_TOOL_CALLS_BYTES, reasoningChars(), sessionId, start, before, PAGE_SIZE);

  for (const row of rows) {
    if (row.role !== "tool" && typeof row.content === "string") {
      const bytes = row.content_bytes ?? Buffer.byteLength(row.content, "utf8");
      if (bytes > TRANSCRIPT_WINDOW_BYTES) {
        row.content = clipOversizedNonTool(row.content, TRANSCRIPT_WINDOW_BYTES);
      }
    }
    if (typeof row.reasoning === "string" && (row.reasoning_chars ?? 0) > reasoningChars()) row.reasoning += "\n… trimmed";
  }

  return rows;
}

function hermesRowsFrom(db: Database, sessionId: string, start: number): HermesMessageRow[] {
  const boundary = db.query<Pick<HermesMessageRow, "id" | "role" | "tool_call_id" | "tool_calls"> & { text_bytes: number }, [number, string, number, number]>(
    `SELECT id, role, tool_call_id, NULL AS tool_calls,
       COALESCE(
         CASE
           WHEN role = 'tool' THEN length(CAST(substr(content, 1, ?) AS BLOB))
           ELSE length(CAST(content AS BLOB))
         END,
         0
       ) + COALESCE(length(CAST(tool_calls AS BLOB)), 0) + COALESCE(length(CAST(reasoning AS BLOB)), 0) + COALESCE(length(CAST(role AS BLOB)), 0) + COALESCE(length(CAST(tool_name AS BLOB)), 0) + COALESCE(length(CAST(tool_call_id AS BLOB)), 0) AS text_bytes
     FROM messages
     WHERE session_id = ? AND (active = 1 OR compacted = 1) AND id >= ?
     ORDER BY id ASC LIMIT ?`,
  ).all(TOOL_OUTPUT_CHARS, sessionId, start, PAGE_SIZE);

  let accumulatedBytes = 0;
  let endId: number | null = null;
  let count = 0;
  for (const row of boundary) {
    if (count === 0) {
      count = 1;
      accumulatedBytes = Math.min(row.text_bytes, TRANSCRIPT_WINDOW_BYTES);
      endId = row.id;
      if (accumulatedBytes >= TRANSCRIPT_WINDOW_BYTES) break;
    } else {
      if (accumulatedBytes + row.text_bytes > TRANSCRIPT_WINDOW_BYTES) break;
      count++;
      accumulatedBytes += row.text_bytes;
      endId = row.id;
    }
  }

  if (endId === null) return [];

  const rows = db.query<HermesMessageRow, [number, number, number, number, string, number, number, number]>(
    `SELECT id, role,
       CASE WHEN role = 'tool' THEN substr(content, 1, ?) ELSE substr(content, 1, ?) END AS content,
       tool_call_id, CASE WHEN length(CAST(tool_calls AS BLOB)) <= ? THEN tool_calls ELSE NULL END AS tool_calls,
       length(CAST(tool_calls AS BLOB)) AS tool_calls_bytes,
       tool_name, substr(reasoning, 1, ?) AS reasoning, length(reasoning) AS reasoning_chars, timestamp,
       CASE WHEN role = 'tool' THEN length(content) ELSE NULL END AS output_size,
       CASE WHEN role != 'tool' THEN length(CAST(content AS BLOB)) ELSE NULL END AS content_bytes${rowFacts(db)}
     FROM messages
     WHERE session_id = ? AND (active = 1 OR compacted = 1) AND id >= ? AND id <= ?
     ORDER BY id ASC LIMIT ?`,
  ).all(TOOL_OUTPUT_CHARS, TRANSCRIPT_WINDOW_BYTES + 1, PAGE_TOOL_CALLS_BYTES, reasoningChars(), sessionId, start, endId, count);

  for (const row of rows) {
    if (row.role !== "tool" && typeof row.content === "string") {
      const bytes = row.content_bytes ?? Buffer.byteLength(row.content, "utf8");
      if (bytes > TRANSCRIPT_WINDOW_BYTES) {
        row.content = clipOversizedNonTool(row.content, TRANSCRIPT_WINDOW_BYTES);
      }
    }
    if (typeof row.reasoning === "string" && (row.reasoning_chars ?? 0) > reasoningChars()) row.reasoning += "\n… trimmed";
  }

  return rows;
}

function hermesMetadata(session: { model?: string | null; model_config?: string | null } | null): ConversationMetadata {
  let reasoningEffort: string | null = null;
  if (session?.model_config) {
    try {
      const parsed = JSON.parse(session.model_config) as {
        reasoning_config?: { enabled?: unknown; effort?: unknown } | string;
        reasoning_effort?: unknown;
      };
      const config = parsed.reasoning_config;
      if (typeof config === "object" && config !== null) {
        if (config.enabled === false) reasoningEffort = "off";
        else if (typeof config.effort === "string") reasoningEffort = config.effort;
      } else if (typeof config === "string") reasoningEffort = config;
      else if (typeof parsed.reasoning_effort === "string") reasoningEffort = parsed.reasoning_effort;
    } catch {}
  }
  return { model: session?.model ?? null, reasoning_effort: reasoningEffort };
}

/** How many of a session's last rows say which call waits: one turn's calls and the prompt that started it. */
const HERMES_PENDING_ROWS = 64;

/** The most of state.db (with its WAL) copied to read the call that waits; a bigger one leaves the screen's card. */
export const HERMES_PENDING_BYTES = 64 * 1024 * 1024;

/**
 * A session's last rows, oldest first, for the call that waits on the user (dialogs/hermes-record.ts), read from a
 * private copy of state.db (sqlite-snapshot.ts): Hermes writes it as it runs, and an open of the live file could write
 * beside it. Each row's `tool_calls` as long as it is: a cut one would read as no call.
 */
export function hermesPendingMessages(dbPath: string, sessionId: string): HermesMessage[] {
  return readSqliteSnapshot(dbPath, (db) => db.query<HermesMessage, [string, number]>(
    "SELECT role, tool_calls, tool_call_id FROM messages WHERE session_id = ? AND (active = 1 OR compacted = 1) ORDER BY id DESC LIMIT ?",
  ).all(sessionId, HERMES_PENDING_ROWS).reverse(), null, HERMES_PENDING_BYTES, undefined, "always");
}

/** `hermesPendingMessages` on a file thread: copying state.db must not hold the server's thread. */
export async function hermesPendingMessagesOffThread(dbPath: string, sessionId: string): Promise<HermesMessage[]> {
  try { return await fileTask<HermesMessage[]>({ op: "hermes-pending", path: dbPath, session: sessionId }); }
  catch (error) { throw error instanceof FileBusyError ? error : new SnapshotUnavailable(); }
}

/** Page contents name the cache version so WAL edits invalidate unchanged row counts. */
export function hermesConversationPage(
  sessionId: string,
  dbPath: string,
  page: ConversationPage = {},
): RecognizedConversation {
  try {
    statSync(dbPath);
  } catch {
    throw new ConversationUnavailable("transcript_missing");
  }

  let db: Database;
  try {
    db = new Database(dbPath, { readonly: true, create: false });
  } catch {
    throw new ConversationUnavailable("transcript_missing");
  }

  try {
    return db.transaction((): RecognizedConversation => {
      const sessionRow = db.query<{
        id: string;
        model?: string | null;
        model_config?: string | null;
        started_at: number;
      }, [string]>(
        "SELECT id, model, model_config, started_at FROM sessions WHERE id = ?",
      ).get(sessionId);

      const firstRow = db.query<{ id: number }, [string]>(
        "SELECT id FROM messages WHERE session_id = ? AND (active = 1 OR compacted = 1) ORDER BY id ASC LIMIT 1",
      ).get(sessionId);

      if (!firstRow) {
        throw new ConversationNotStarted(sessionId, "hermes-transcript");
      }

      const identity = hermesTranscriptIdentity(dbPath, sessionRow?.started_at ?? "");
      if (!identity) throw new ConversationUnavailable("transcript_missing");
      const historyId = `hermes:${sessionId}:${identity}`;
      const cacheKey = page.before !== undefined
        ? `${dbPath}\0${historyId}\0before:${page.before}:${page.since ?? ""}`
        : `${dbPath}\0${historyId}\0from:${page.from ?? ""}`;
      const prefix = `${historyId}:`;

      const parseCursor = (cursor: string): number => {
        if (!cursor.startsWith(prefix)) throw new HistoryChanged();
        const value = cursor.slice(prefix.length);
        const id = Number(value);
        if (!/^\d+$/.test(value) || !Number.isSafeInteger(id) || id < firstRow.id) throw new HistoryChanged();
        const row = db.query<{ id: number }, [string, number]>(
          "SELECT id FROM messages WHERE session_id = ? AND (active = 1 OR compacted = 1) AND id = ?",
        ).get(sessionId, id);
        if (!row) throw new HistoryChanged();
        return id;
      };

      let rows: HermesMessageRow[];
      let start: number;
      if (page.before !== undefined) {
        const before = parseCursor(page.before);
        const floor = page.since === undefined ? firstRow.id : parseCursor(page.since);
        if (floor > before) throw new HistoryChanged();
        rows = hermesRowsBefore(db, sessionId, before, floor);
        start = rows[0]?.id ?? floor;
      } else {
        if (page.since !== undefined) throw new HistoryChanged();
        const newest = hermesRowsBefore(db, sessionId, Number.MAX_SAFE_INTEGER, firstRow.id);
        const held = page.from === undefined ? null : parseCursor(page.from);
        if (held !== null && held >= newest[0]!.id) {
          rows = hermesRowsFrom(db, sessionId, held);
          start = held;
        } else {
          rows = newest;
          start = newest[0]!.id;
        }
      }
      const cursor = start > firstRow.id ? `${prefix}${start}` : null;
      const metadata = hermesMetadata(sessionRow);
      const signature = createHash("sha256").update(JSON.stringify([rows, metadata, cursor])).digest("base64url");
      const version = answerVersion(cacheKey, signature);
      const cached = hermesCache.get(cacheKey);
      if (cached?.signature === signature) {
        return { source: "hermes-transcript", turns: cached.turns, metadata, cursor, history_id: historyId, version };
      }
      const turns = parseHermesRows(rows, identity);
      hermesCache.set(cacheKey, { signature, turns });
      if (hermesCache.size > 64) hermesCache.delete(hermesCache.keys().next().value!);

      return {
        source: "hermes-transcript",
        turns,
        metadata,
        cursor,
        history_id: historyId,
        version,
      };
    })();
  } catch (error) {
    if (error instanceof HistoryChanged || error instanceof ConversationNotStarted || error instanceof ConversationUnavailable) {
      throw error;
    }
    throw new ConversationUnavailable("transcript_missing");
  } finally {
    try { db.close(); } catch {}
  }
}

/** One of Hermes's own image hints: `[Image attached at: <path>]` (agent/image_routing.py). */
const IMAGE_HINT = /^\[Image attached at: ([^\n\]]+)\]$/;
/** The stand-in Hermes's text-only store projection leaves for each attached picture. */
const SCREENSHOT_PLACEHOLDER = "[screenshot]";

/** A path as a Markdown destination the file API reads back exactly: each segment percent-encoded, brackets and parentheses too. */
const markdownPath = (path: string): string => path.split("/").map((segment) => encodeURIComponent(segment).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)).join("/");

/**
 * A prompt whose stored text ends in Hermes's own picture hints (`caption\n\n[Image attached at: <path>]`, one
 * line per picture, then the `[screenshot]` Hermes's store writes for each picture it attached), split into
 * its caption and a Markdown image of each local file, as Hermes's own history reads the block
 * (tui_gateway/session_history.py), though a picture sent with Hermes's default caption is shown too: the chat shows each through the file API as any local Markdown image
 * (src/lib/markdownImages.ts), or keeps the link. Null, and the text left as written, unless every hint
 * names an absolute POSIX path and each has its `[screenshot]` (words alone attach nothing). The images go
 * before the words, as the chat shows other agents' prompt pictures, so nothing in the words (an open code
 * fence) can take them in.
 */
export function hermesPromptPictures(text: string): { caption: string; images: string } | null {
  const split = text.indexOf("\n\n[Image attached at: ");
  if (split <= 0) return null;
  const caption = text.slice(0, split);
  const lines = text.slice(split + 2).split("\n");
  let placeholders = 0;
  while (lines.length > 0 && lines.at(-1) === SCREENSHOT_PLACEHOLDER) { lines.pop(); placeholders++; }
  const paths = lines.map((line) => IMAGE_HINT.exec(line)?.[1]);
  if (paths.length === 0 || placeholders !== paths.length
    || paths.some((path) => path === undefined || !path.startsWith("/") || path.startsWith("//") || /[\u0000-\u001f\u007f\\]/.test(path))) return null;
  return { caption, images: (paths as string[]).map((path) => `![${path.slice(path.lastIndexOf("/") + 1)}](${markdownPath(path)})`).join("\n") };
}

export function parseHermesRows(rows: readonly HermesMessageRow[], identity?: string): ConversationTurn[] {
  const turns: ConversationTurn[] = [];
  /** each call id's parts: one, or each call of a batch Hermes kept whole, answered by one row */
  const pendingTools = new Map<string, Extract<ConversationPart, { kind: "tool" }>[]>();
  /** the replies Hermes ended a turn with: the last part of a turn, one of these is its final answer */
  const answers = new Set<ConversationPart>();
  const makeRef = (callId: string) => identity ? hermesOutputRef(identity, callId) : callId;
  for (const row of rows) {
    try {
      const ts = parseTimestamp(row.timestamp);

      if (row.role === "user") {
        const text = typeof row.content === "string" ? row.content : "";
        // the pictures come off the stored text first: a skill invocation's parser keeps only its request
        const pictures = hermesPromptPictures(text);
        const invocation = hermesSkillPrompt(pictures?.caption ?? text);
        turns.push({
          role: "user",
          ts,
          parts: [{ kind: "text", text: pictures === null ? invocation?.request ?? text : `${pictures.images}\n\n${invocation?.request ?? pictures.caption}` }, ...(invocation?.skills ?? []).map((skill) => ({ kind: "skill" as const, skill }))],
          text_rows: [row.id],
        });
      } else if (row.role === "assistant") {
        let turn = turns[turns.length - 1];
        if (!turn || turn.role !== "assistant") {
          turn = { role: "assistant", ts, parts: [], text_rows: [] };
          turns.push(turn);
        }
        if (ts) turn.end_ts = ts;

        if (typeof row.reasoning === "string" && row.reasoning.trim().length > 0) {
          turn.parts.push({ kind: "thinking", text: row.reasoning.trim() });
        }

        let called = row.tool_calls !== null && row.tool_calls !== "" || (row.tool_calls_bytes ?? 0) > 0;
        if (row.tool_calls) {
          try {
            const parsed = JSON.parse(row.tool_calls) as unknown;
            if (Array.isArray(parsed)) {
              called = parsed.length > 0;
              for (const item of parsed) {
                if (typeof item !== "object" || item === null) continue;
                const call = item as Record<string, unknown>;
                const callId = String(call.id ?? call.tool_call_id ?? "");
                const fn = (typeof call.function === "object" && call.function !== null ? call.function : call) as Record<string, unknown>;
                const name = String(fn.name ?? call.name ?? "tool");
                const rawArgs = "arguments" in fn ? fn.arguments : "arguments" in call ? call.arguments : "{}";
                const { inputStr, inputObj } = parseToolInput(rawArgs);
                // a `tool_call` carrying `{"calls":[{name, arguments}]}` is a batch: each call shows as its own tool
                const calls = name === "tool_call" ? batchedCalls(inputObj) : null;
                const wanted = calls ?? [{ name, input: inputStr, obj: inputObj }];
                const parts: Extract<ConversationPart, { kind: "tool" }>[] = [];
                for (const wantedCall of wanted) {
                  const toolPart: Extract<ConversationPart, { kind: "tool" }> = {
                    kind: "tool",
                    name: wantedCall.name,
                    summary: hermesToolSummary(wantedCall.name, wantedCall.obj),
                    input: wantedCall.input,
                    output: "",
                  };
                  turn.parts.push(toolPart);
                  parts.push(toolPart);
                }
                if (callId) pendingTools.set(callId, parts);
              }
            }
          } catch {}
        } else if ((row.tool_calls_bytes ?? 0) > PAGE_TOOL_CALLS_BYTES) {
          turn.parts.push({ kind: "tool", name: "tool", summary: "", input: "", output: "", arguments_omitted: true });
        }

        if (typeof row.content === "string" && row.content.trim().length > 0) {
          const text: Extract<ConversationPart, { kind: "text" }> = { kind: "text", text: row.content };
          turn.parts.push(text);
          (turn.text_rows ??= []).push(row.id);
          // the turn's answer: a reply that called no tool and ended on the provider's stop (Hermes writes its replies
          // on the way with another reason or none), in the conversation as it stands, neither compaction's summary
          // nor a failed or hidden turn's row
          if (!called && row.finish_reason === "stop" && row.active !== 0 && row.summary !== 1 && row.display_kind !== "failed_turn" && row.display_kind !== "hidden") answers.add(text);
        }
      } else if (row.role === "tool") {
        const callId = row.tool_call_id ?? "";
        const toolParts = pendingTools.get(callId);
        const rawOutput = typeof row.content === "string" ? row.content : "";
        // the tool the row names, as the full-output read takes it (hermesToolOutput): for a call through the bridge, the
        // tool it ran (agent/tool_executor.py); the call's own name only where the row names none
        const named = (name: string | undefined) => row.tool_name || name || "";

        if (toolParts && toolParts.length > 1) {
          // a batch kept whole: each entry's own result, read from the row, or the batch's one error on its first call. A
          // row longer than a page reads is cut, so it too goes whole on the first call, whose full output is the row
          const entries = toolParts.map((_part, index) => batchEntryResult(rawOutput, index));
          if (entries.some((entry) => entry !== null)) {
            toolParts.forEach((part, index) => {
              const entry = entries[index];
              if (!entry) return;
              trimOutput(part, entry.output, makeRef(callId));
              if (entry.failed) part.error = true;
            });
          } else {
            const { output, failed } = hermesToolResult(named(toolParts[0]!.name), rawOutput);
            trimOutput(toolParts[0]!, output, makeRef(callId), row.output_size ?? undefined);
            if (failed) toolParts[0]!.error = true;
          }
          pendingTools.delete(callId);
        } else if (toolParts) {
          const toolPart = toolParts[0]!;
          const { output, failed } = hermesToolResult(named(toolPart.name), rawOutput);
          trimOutput(toolPart, output, makeRef(callId), row.output_size ?? undefined);
          if (failed) toolPart.error = true;
          pendingTools.delete(callId);
        } else {
          const { output, failed: isFailed } = hermesToolResult(named(undefined), rawOutput);
          let turn = turns[turns.length - 1];
          if (!turn || turn.role !== "assistant") {
            turn = { role: "assistant", ts, parts: [], text_rows: [] };
            turns.push(turn);
          }
          const orphan: Extract<ConversationPart, { kind: "tool" }> = {
            kind: "tool",
            name: row.tool_name ?? "tool",
            summary: row.tool_name ?? "tool",
            input: "",
            output: "",
          };
          trimOutput(orphan, output, makeRef(callId), row.output_size ?? undefined);
          if (isFailed) orphan.error = true;
          turn.parts.push(orphan);
        }
      }
    } catch {}
  }

  for (const turn of turns) {
    const last = turn.parts.at(-1);
    if (turn.role === "assistant" && last?.kind === "text" && answers.has(last)) last.phase = "final_answer";
  }
  return turns;
}

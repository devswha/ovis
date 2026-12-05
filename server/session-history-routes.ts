/**
 * GET /api/sessions/history?workspace_id=&agent=&pane_id=: the earlier sessions of one agent in a
 * workspace's folder (session-history.ts). A row's first message is prompt text, so a device
 * that may only watch is refused here as well as by the access gate in index.ts, and nothing
 * the listing returns is logged.
 *
 * Claude keeps one store per CLAUDE_CONFIG_DIR, and two stores can hold the same session id. A
 * Claude listing asked for from a pane (`pane_id`) lists the store of that pane's Claude, found as
 * the live chat finds it (claude-store.ts paneClaudeSource), and binds each row's Resume to that
 * pane and store: POST /api/sessions/resume finds the store again, refuses one that changed, and
 * starts the session in it. A pane herdr reports processes for and no Claude among them has the
 * server's default store; one whose processes or store cannot be told gets an error, never the
 * default store. On Windows herdr names only the pane's shell, so its Claude is looked for under
 * `shell_pid` in the process table. A source with no CLAUDE_CONFIG_DIR exported is bound only where
 * the environment a new tab inherits exports none either (claude-store.ts herdrLaunchSource).
 */
import { basename, dirname } from "node:path";
import { continuesTargetForAgent } from "../shared/continues.ts";
import type { SessionContinueResponse, SessionHistoryResponse, SessionResumeResponse, SessionSnapshot } from "../shared/protocol.ts";
import { AmbiguousClaudeStore, claudeRecordOnlyIn, claudeStoreOf, herdrLaunchSource, hintedClaudeSource, isClaudeProcess, paneClaudeSource, processLaunchSource, windowsShellClaude, type ClaudeSource, type PaneProcess } from "./claude-store.ts";
import { rolloutThread } from "./codex.ts";
import { paneTranscript, type NativeTranscript } from "./conversation.ts";
import { ConversationNotStarted, ConversationUnavailable } from "./conversation-shared.ts";
import { coreConnection, hcMachine } from "./herdr-core/runtime.ts";
import { capabilities } from "./runtime/capabilities.ts";
import { agentLaunch, continueAgentLaunch, type ContinueLaunchOptions } from "./agent-launch.ts";
import { findContinuesExecutable } from "./agents-routes.ts";
import { recentProcessTable } from "./gjc-runtime.ts";
import { herdrSocketPath, paneProcessInfo, sessionSnapshot, tabClose, tabCreate } from "./herdr/client.ts";
import { badRequest, errorResponse, jsonResponse, readJsonObject } from "./http.ts";
import { resolveAgent } from "./pane-context.ts";
import { isSessionHistoryAgent, listSessions, type SessionHistoryOptions } from "./session-history.ts";
import type { ProcessRow } from "./windows-processes.ts";
import { userHome } from "./user-home.ts";
import { PiMetadataBusy } from "./pi-session-metadata.ts";
import { lockSessionResume, resumeSessionId } from "./session-resume.ts";

export const SESSION_HISTORY_PATH = "/api/sessions/history";
export const SESSION_RESUME_PATH = "/api/sessions/resume";
export const SESSION_CONTINUE_PATH = "/api/sessions/continue";

type Snapshot = Pick<SessionSnapshot, "workspaces" | "tabs" | "panes">;
export interface PaneProcesses { shell_pid?: number | null; foreground_processes?: PaneProcess[] }

interface StoreOptions {
  stores?: SessionHistoryOptions;
  snapshot?: () => Promise<Snapshot>;
  paneProcesses?: (paneId: string) => Promise<PaneProcesses | undefined>;
  launchSource?: () => Promise<ClaudeSource>;
  platform?: string;
  table?: () => Promise<ProcessRow[]>;
  tabs?: { create: typeof tabCreate; start: typeof agentLaunch; close: typeof tabClose };
  launchCheckMs?: number;
  agentResume?: { active(harness: string, session: string): Promise<boolean>; take(harness: string, session: string): void };
}

const CLAUDE_SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STORE_KEY = /^[0-9a-f]{24}$/;
const refuse = (status: number, code: string, message: string) => jsonResponse({ error: { code, message } }, status);
const storeUnknown = () => refuse(409, "claude_store_unknown", "which Claude store this pane uses cannot be told");

const herdrPaneProcesses = (paneId: string): Promise<PaneProcesses | undefined> => paneProcessInfo(paneId);

const launchKeepsAbsence = async (options: StoreOptions): Promise<boolean> =>
  (await (options.launchSource ?? defaultLaunchSource)()).state === "absent";

/** herdr's server hands a new tab its environment; on herdr-core the core process does, not this server. */
async function defaultLaunchSource(): Promise<ClaudeSource> {
  if (capabilities().spawner === "server") return herdrLaunchSource(herdrSocketPath());
  // hc not answering: no proof of what a new terminal gets, so no resume offered from it
  const status = await coreConnection().call("server.status", {}).catch(() => null);
  return typeof status?.pid === "number" ? processLaunchSource(status.pid) : { state: "unreadable" };
}

/**
 * A workspace's folder: its worktree checkout when herdr names one, else the folder of its
 * first tab's first pane, where herdr opens a new tab.
 */
export function workspaceFolder(snapshot: Snapshot, workspaceId: string): string | null {
  const workspace = snapshot.workspaces.find((entry) => entry.workspace_id === workspaceId);
  if (!workspace) return null;
  if (workspace.worktree?.checkout_path) return workspace.worktree.checkout_path;
  const tabs = snapshot.tabs.filter((tab) => tab.workspace_id === workspaceId).sort((a, b) => a.number - b.number);
  for (const tab of tabs) {
    const pane = snapshot.panes.find((entry) => entry.tab_id === tab.tab_id && typeof entry.cwd === "string" && entry.cwd !== "");
    if (pane?.cwd) return pane.cwd;
  }
  return null;
}

const isClaude = (entry: PaneProcess) => isClaudeProcess({ name: entry.name ?? undefined, argv0: entry.argv0 ?? undefined, argv: entry.argv ?? undefined });

async function paneStore(paneId: string, options: StoreOptions, { reportedClaude = false, started = false } = {}): Promise<{ store: NonNullable<Awaited<ReturnType<typeof claudeStoreOf>>>; claude: boolean; wrapped: boolean; pid: number | null } | null> {
  let processes: PaneProcesses | undefined;
  try { processes = await (options.paneProcesses ?? herdrPaneProcesses)(paneId); } catch { return null; }
  // only processes herdr reported say there is no Claude: an answer without them is no answer
  let foreground = processes?.foreground_processes;
  if (processes === undefined || !Array.isArray(foreground) || foreground.length === 0) return null;
  const platform = options.platform ?? process.platform;
  const table = options.table ?? recentProcessTable;
  const home = options.stores?.home ?? userHome();
  if (platform === "win32" && !foreground.some(isClaude)) {
    // herdr names only the shell on Windows, even while Claude runs in it
    if (typeof processes.shell_pid !== "number") return null;
    let below: PaneProcess[] | null;
    try { below = await windowsShellClaude(processes.shell_pid, table, home); } catch { return null; }
    if (below === null) return null;
    foreground = below;
  }
  let wrapper: Awaited<ReturnType<typeof hintedClaudeSource>> = null;
  if (platform === "linux" && capabilities().foreground === "job") {
    // The snapshot's agent can lag the foreground job, and its argv can say "claude" even for a wrapper.
    try { wrapper = await hintedClaudeSource(foreground, { requireReadable: reportedClaude && !foreground.some(isClaude) }); }
    catch (error) { if (error instanceof AmbiguousClaudeStore) return null; throw error; }
  }
  const observed = wrapper === null ? foreground : foreground.filter(({ pid }) => !wrapper.pids.includes(pid));
  const claude = observed.filter(isClaude);
  // A source lists the wrapper's store, but a new tab must prove where its actual Claude writes.
  const selectedWrapper = started ? null : wrapper;
  const source = selectedWrapper === null ? await paneClaudeSource(observed, home, platform, table) : selectedWrapper.source;
  const store = await claudeStoreOf(source, selectedWrapper?.home ?? home, options.stores?.env ?? process.env);
  return store === null ? null : { store, claude: claude.length > 0, wrapped: wrapper !== null, pid: claude.length === 1 ? claude[0]?.pid ?? null : null };
}

/**
 * The store the Claude a resume started in `paneId` came up on, once it says one, and whether it
 * writes `listedDir`; null when it says no store within `launchCheckMs`. Linux and macOS read a
 * process's environment exactly (/proc, sysctl). Windows lets no one read it: the store there is
 * found by Claude's live PID record, which must be in the listed store's folder and in no other
 * store Claude may use (claude-store.ts claudeRecordOnlyIn: a copy of a store holds the same
 * record). Claude writes the record as it starts, so it is waited for too.
 */
async function startedStore(paneId: string, listedDir: string, options: StoreOptions, stopped: () => boolean = () => false): Promise<{ store: NonNullable<Awaited<ReturnType<typeof paneStore>>>["store"]; writesListed: boolean } | null> {
  const deadline = Date.now() + (options.launchCheckMs ?? 15_000);
  const platform = options.platform ?? process.platform;
  const home = options.stores?.home ?? userHome();
  let landed: Awaited<ReturnType<typeof paneStore>> = null;
  for (;;) {
    if (stopped()) return null;
    const found = await paneStore(paneId, options, { started: true });
    if (found?.claude) {
      landed = found;
      if (platform === "linux" || platform === "darwin") return { store: found.store, writesListed: true };
      if (found.pid !== null && await claudeRecordOnlyIn(home, found.pid, listedDir, platform, options.table ?? recentProcessTable)) return { store: found.store, writesListed: true };
    }
    if (Date.now() >= deadline) return landed === null ? null : { store: landed.store, writesListed: false };
    await Bun.sleep(200);
  }
}

/**
 * Whether a started Claude came up on the listed store: the same key, or, where its store was found
 * by its Windows PID record (which cannot say how the store was chosen), the same folder.
 */
const sameStore = (landed: { key: string; place: string; chosen: boolean }, listed: { key: string; place: string }) =>
  landed.key === listed.key || (!landed.chosen && landed.place === listed.place);

const inStore = (stores: SessionHistoryOptions | undefined, { dir, project }: { dir: string; project: string | null }): SessionHistoryOptions =>
  ({ ...stores, env: { ...(stores?.env ?? process.env), CLAUDE_CONFIG_DIR: dir }, claudeProjectName: project });

export async function handleSessionHistoryRequest(request: Request, url: URL, options: { readOnly: boolean } & StoreOptions): Promise<Response> {
  if (request.method !== "GET") return badRequest("method_not_allowed", "use GET");
  if (options.readOnly) return jsonResponse({ error: { code: "read_only", message: "this device can only watch" } }, 403);
  const workspaceId = url.searchParams.get("workspace_id") ?? "";
  if (workspaceId === "") return badRequest("missing_workspace_id", "workspace_id is required");
  const agent = url.searchParams.get("agent") ?? "";
  if (!isSessionHistoryAgent(agent)) return badRequest("invalid_agent", "agent must name an agent whose sessions are listed");
  const paneId = url.searchParams.get("pane_id");
  if (paneId === "") return badRequest("invalid_pane_id", "pane_id must name a pane");
  let snapshot;
  try { snapshot = await (options.snapshot ?? sessionSnapshot)(); } catch (error) { return errorResponse(error); }
  if (!snapshot.workspaces.some((entry) => entry.workspace_id === workspaceId)) {
    return jsonResponse({ error: { code: "workspace_not_found", message: "no such workspace" } }, 404);
  }
  // the pane is checked before any store is read: a pane of another workspace lists nothing, and a
  // pane that is gone is a stale source, as the resume route answers it
  const pane = paneId === null ? undefined : snapshot.panes.find((entry) => entry.pane_id === paneId);
  if (paneId !== null) {
    if (pane === undefined) return refuse(409, "stale_source", "the pane the list was asked for is gone: list the sessions again");
    if (pane.workspace_id !== workspaceId) return badRequest("pane_not_in_workspace", "pane_id must name a pane of the workspace");
  }
  const cwd = workspaceFolder(snapshot, workspaceId);
  if (cwd === null) return jsonResponse({ error: { code: "no_folder", message: "the workspace has no folder to list sessions for" } }, 409);
  let sessions;
  if (agent === "claude" && paneId !== null) {
    const found = await paneStore(paneId, options, { reportedClaude: pane?.agent === "claude" });
    if (found === null) return storeUnknown();
    const { store } = found;
    // a store whose choice cannot be repeated in a new tab is listed without a source: its Resume is withheld
    const repeatable = !found.wrapped && (store.env !== null || await launchKeepsAbsence(options));
    const source = repeatable ? { pane_id: paneId, store_key: store.key } : null;
    sessions = listSessions("claude", cwd, inStore(options.stores, store)).map((row) =>
      found.wrapped ? { ...row, resume: null } : row.resume === null || source === null ? row : { ...row, resume: { ...row.resume, source } });
  } else {
    try { sessions = await listSessions(agent, cwd, options.stores); }
    catch (error) {
      if (!(error instanceof PiMetadataBusy)) throw error;
      const response = refuse(503, "session_history_busy", error.message);
      response.headers.set("retry-after", "1");
      response.headers.set("cache-control", "no-store");
      return response;
    }
  }
  const answer: SessionHistoryResponse = { workspace_id: workspaceId, agent, cwd, sessions };
  const response = jsonResponse(answer);
  response.headers.set("cache-control", "no-store");
  return response;
}

/**
 * How long a resume's request is kept open, in seconds from its start (holdOpen). The resume answers
 * by RESUME_ANSWER_MS, before Bun would drop it with nothing said: herdr's calls each have a limit,
 * but enough of them (the start of its Claude: 10 s of retries of a shell not up yet, then one
 * agent.start of up to 60 s; the check of the store it came up on; reads around them) add up past any
 * one budget. Bun takes at most 255; the PC proxy waits 165 s (machine-api.ts slowMachinePath).
 */
export const RESUME_BUDGET_S = 150;
const RESUME_ANSWER_MS = (RESUME_BUDGET_S - 10) * 1000;
const timedOut = () => refuse(504, "resume_timed_out", "the resume took too long, so it was stopped; a tab it started is closed once its start ends");
const inProgress = () => refuse(409, "resume_in_progress", "this session is still being resumed: try again once that ends");

/**
 * POST /api/sessions/resume (SessionResumeRequest): one listed Claude session, started in the store
 * its row was listed from. The store is found again from the pane: a pane gone, moved or now on
 * another store is 409 stale_source, one that cannot be told 409 claude_store_unknown, and nothing
 * is created for either. A pane of the workspace that reports the session from the same store
 * folder (however that folder was chosen: both would write one transcript) is answered `opened`
 * (the client selects it; herdr's focus is not moved). Otherwise a new tab gets the session's
 * `claude --resume`, with only the CLAUDE_CONFIG_DIR the source had exported in its environment. A
 * source with none exported is started with none, and only where the environment a new tab
 * inherits exports none either (herdrLaunchSource); otherwise 409 launch_unsupported before any tab
 * is made. The tab's shell can still export the variable itself (a startup file): the started
 * Claude's store is read back, and one on another store has its tab closed and is 409
 * launch_store_changed; one that does not say its store in time is closed too, 409
 * launch_store_unknown.
 *
 * `holdOpen` asks the server to keep the request open for a number of seconds, counted from its
 * start: Bun 1.4 sets a request's deadline at its start plus the last timeout given once its body is
 * in, so asking again for the same time moves nothing.
 */
export async function handleSessionResumeRequest(request: Request, options: { readOnly: boolean; holdOpen?: (seconds: number) => void; deadline?: Promise<void> } & StoreOptions): Promise<Response> {
  if (request.method !== "POST") return badRequest("method_not_allowed", "use POST");
  if (options.readOnly) return jsonResponse({ error: { code: "read_only", message: "this device can only watch" } }, 403);
  const body = await readJsonObject<{ workspace_id?: unknown; pane_id?: unknown; agent?: unknown; session_id?: unknown; store_key?: unknown }>(request);
  if (body instanceof Response) return body;
  // after the body is read: a timeout given before it is dropped as it is read
  options.holdOpen?.(RESUME_BUDGET_S);
  if (typeof body.workspace_id !== "string" || body.workspace_id === "") return badRequest("missing_workspace_id", "workspace_id is required");
  if (typeof body.pane_id !== "string" || body.pane_id === "") return badRequest("invalid_pane_id", "pane_id must name the pane the list came from");
  if (body.agent !== "claude") return badRequest("invalid_agent", "only a Claude session is resumed here");
  if (typeof body.session_id !== "string" || !CLAUDE_SESSION.test(body.session_id)) return badRequest("invalid_session_id", "session_id must be a Claude session id");
  if (typeof body.store_key !== "string" || !STORE_KEY.test(body.store_key)) return badRequest("invalid_store_key", "store_key must be the key the list gave");
  const { workspace_id: workspaceId, pane_id: paneId, session_id: sessionId, store_key: storeKey } = body as { workspace_id: string; pane_id: string; session_id: string; store_key: string };
  const run = { late: false };
  const work = resumeIn({ workspaceId, paneId, sessionId, storeKey }, options, run).catch((error: unknown) => errorResponse(error));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const due = options.deadline ?? new Promise<void>((resolve) => { timer = setTimeout(resolve, RESUME_ANSWER_MS); });
  const deadline = due.then(() => { run.late = true; return timedOut(); });
  try { return await Promise.race([work, deadline]); } finally { clearTimeout(timer); }
}

async function resumeIn(
  { workspaceId, paneId, sessionId, storeKey }: { workspaceId: string; paneId: string; sessionId: string; storeKey: string },
  options: StoreOptions,
  run: { late: boolean },
): Promise<Response> {
  using lock = lockSessionResume("claude", sessionId);
  if (!lock) return inProgress();
  let snapshot;
  try { snapshot = await (options.snapshot ?? sessionSnapshot)(); } catch (error) { return errorResponse(error); }
  if (!snapshot.workspaces.some((entry) => entry.workspace_id === workspaceId)) return refuse(404, "workspace_not_found", "no such workspace");
  const source = snapshot.panes.find((pane) => pane.pane_id === paneId);
  if (source === undefined) return refuse(409, "stale_source", "the pane the list came from is gone: list the sessions again");
  if (source.workspace_id !== workspaceId) return badRequest("pane_not_in_workspace", "pane_id must name a pane of the workspace");
  const cwd = workspaceFolder(snapshot, workspaceId);
  if (cwd === null) return refuse(409, "no_folder", "the workspace has no folder to list sessions for");
  const found = await paneStore(paneId, options, { reportedClaude: source.agent === "claude" });
  if (found === null) return storeUnknown();
  const { store } = found;
  if (store.key !== storeKey) return refuse(409, "stale_source", "the pane's Claude store changed since the list: list the sessions again");
  if (!listSessions("claude", cwd, inStore(options.stores, store)).some((row) => row.id === sessionId && row.resume !== null)) {
    return refuse(404, "session_not_found", "no such session in this folder's store");
  }
  if (await options.agentResume?.active("claude", sessionId)) return refuse(409, "session_in_use", "an agent's child is running this session");
  for (const pane of snapshot.panes) {
    if (pane.pane_id.includes("/") || resumeSessionId("claude", pane.agent_session) !== sessionId) continue;
    const showing = pane.pane_id === paneId ? found : await paneStore(pane.pane_id, options, { reportedClaude: pane.agent === "claude" });
    if (showing?.store.place === store.place) {
      options.agentResume?.take("claude", sessionId);
      return jsonResponse({ action: "opened", workspace_id: pane.workspace_id, pane_id: pane.pane_id } satisfies SessionResumeResponse);
    }
  }
  if (found.wrapped) return refuse(409, "launch_wrapped", "a new tab cannot resume this Claude session through its wrapper");
  if (store.env === null && !await launchKeepsAbsence(options)) return refuse(409, "launch_unsupported", "a new tab here would not start Claude in the same store");
  const tabs = options.tabs ?? { create: tabCreate, close: tabClose };
  if (run.late) return timedOut();
  try {
    options.agentResume?.take("claude", sessionId);
    const created = await tabs.create({ workspaceId, cwd, ...(store.env === null ? {} : { env: store.env }) });
    const abandon = async () => { await tabs.close(created.tab.tab_id); return timedOut(); };
    if (run.late) return await abandon();
    const agent = { kind: "claude", args: ["--resume", sessionId] };
    const launched = await (options.tabs ? options.tabs.start(created.root_pane.pane_id, agent)
      : agentLaunch(created.root_pane.pane_id, agent, undefined, undefined, { resumeLock: lock }));
    if (run.late) return await abandon();
    if (launched.agent_started) {
      const landed = await startedStore(created.root_pane.pane_id, store.dir, options, () => run.late);
      if (run.late) return await abandon();
      if (landed === null) {
        await tabs.close(created.tab.tab_id);
        return refuse(409, "launch_store_unknown", "the new tab's Claude did not say its store in time, so its tab was closed");
      }
      if (!landed.writesListed || !sameStore(landed.store, store)) {
        await tabs.close(created.tab.tab_id);
        return refuse(409, "launch_store_changed", "the new tab's shell chose another Claude store, so its tab was closed");
      }
    }
    return jsonResponse({ action: "created", workspace_id: created.tab.workspace_id, pane_id: created.root_pane.pane_id, ...launched } satisfies SessionResumeResponse);
  } catch (error) {
    return errorResponse(error);
  }
}

export interface ContinueOptions extends StoreOptions {
  continuesExecutable?: () => Promise<string | null>;
  paneTranscript?: (paneId: string, codexHome?: string, snapshot?: SessionSnapshot, devinDbPath?: string, opencodeDb?: string, hermesHome?: string) => Promise<NativeTranscript>;
  continueLaunch?: (paneId: string, launch: ContinueLaunchOptions) => ReturnType<typeof continueAgentLaunch>;
}

const CONTINUE_SESSION_ID = /^[A-Za-z0-9_][A-Za-z0-9_.:+-]{0,255}$/;
const continueTimedOut = () => refuse(504, "continue_timed_out", "continuing took too long, so it was stopped; a tab it started is closed once its start ends");

function sessionFromTranscript(transcript: NativeTranscript): { agent: string | null; id: string | null } {
  switch (transcript.source) {
    case "claude-transcript":
      return { agent: "claude", id: basename(transcript.path, ".jsonl") || null };
    case "codex-transcript":
      return { agent: "codex", id: rolloutThread(transcript.path) };
    case "agy-transcript":
      return { agent: "agy", id: ("agy" in transcript ? transcript.agy?.session : undefined) ?? null };
    case "grok-transcript":
      return { agent: "grok", id: basename(dirname(transcript.path)) || null };
    case "cmd-transcript":
      return { agent: "cmd", id: basename(transcript.path, ".jsonl") || null };
    case "opencode-transcript":
      return { agent: "opencode", id: transcript.session || null };
    case "devin-transcript":
      return { agent: "devin", id: transcript.session || null };
    case "copilot-transcript":
      return { agent: "copilot", id: basename(dirname(transcript.path)) || null };
    case "kimi-transcript":
      return { agent: "kimi", id: basename(dirname(transcript.path)) || null };
    case "kiro-transcript":
      return { agent: "kiro", id: transcript.session || null };
    case "dsh-transcript":
      return { agent: "dsh-tui", id: basename(dirname(transcript.path)) || null };
    default:
      return { agent: null, id: null };
  }
}

/**
 * POST /api/sessions/continue (SessionContinueRequest): hands off an agent session to a different
 * agent via `continues resume <id> --in <target> --no-tui` in a fresh tab of `workspace_id`.
 */
export async function handleSessionContinueRequest(
  request: Request,
  options: { readOnly: boolean; holdOpen?: (seconds: number) => void; deadline?: Promise<void> } & ContinueOptions,
): Promise<Response> {
  if (request.method !== "POST") return badRequest("method_not_allowed", "use POST");
  if (options.readOnly) return jsonResponse({ error: { code: "read_only", message: "this device can only watch" } }, 403);
  const body = await readJsonObject<{ workspace_id?: unknown; target?: unknown; pane_id?: unknown; session?: unknown }>(request);
  if (body instanceof Response) return body;
  options.holdOpen?.(RESUME_BUDGET_S);
  if (typeof body.workspace_id !== "string" || body.workspace_id === "") return badRequest("missing_workspace_id", "workspace_id is required");
  if (typeof body.target !== "string" || body.target === "") return badRequest("invalid_target", "target is required");
  const continuesTarget = continuesTargetForAgent(body.target);
  if (continuesTarget === null) return badRequest("invalid_target", "continues does not support that target agent");
  if (body.pane_id !== undefined && (typeof body.pane_id !== "string" || body.pane_id === "")) {
    return badRequest("invalid_pane_id", "pane_id must name a pane");
  }
  let explicitSession: { agent: string; id: string; cwd?: string | null } | null = null;
  if (body.session !== undefined) {
    if (body.session === null || typeof body.session !== "object" || Array.isArray(body.session)) {
      return badRequest("invalid_session", "session must be an object");
    }
    const raw = body.session as { agent?: unknown; id?: unknown; cwd?: unknown };
    if (typeof raw.agent !== "string" || raw.agent === "" || typeof raw.id !== "string" || !CONTINUE_SESSION_ID.test(raw.id)) {
      return badRequest("invalid_session", "session.agent and a valid session.id are required");
    }
    if (raw.cwd !== undefined && raw.cwd !== null && typeof raw.cwd !== "string") {
      return badRequest("invalid_session", "session.cwd must be a string");
    }
    explicitSession = { agent: raw.agent, id: raw.id, ...(raw.cwd !== undefined ? { cwd: raw.cwd } : {}) };
  }
  if (body.pane_id === undefined && explicitSession === null) {
    return badRequest("missing_session", "pane_id or session is required");
  }
  const run = { late: false };
  const work = continueIn({
    workspaceId: body.workspace_id,
    targetKind: body.target,
    continuesTarget,
    paneId: body.pane_id as string | undefined,
    session: explicitSession,
  }, options, run).catch((error: unknown) => errorResponse(error));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const due = options.deadline ?? new Promise<void>((resolve) => { timer = setTimeout(resolve, RESUME_ANSWER_MS); });
  const deadline = due.then(() => { run.late = true; return continueTimedOut(); });
  try { return await Promise.race([work, deadline]); } finally { clearTimeout(timer); }
}

async function continueIn(
  { workspaceId, targetKind, continuesTarget, paneId, session }: {
    workspaceId: string;
    targetKind: string;
    continuesTarget: string;
    paneId?: string;
    session: { agent: string; id: string; cwd?: string | null } | null;
  },
  options: ContinueOptions,
  run: { late: boolean },
): Promise<Response> {
  if (hcMachine() !== null) return refuse(409, "other_machine", "Continue in starts only on the PC that runs Ovis");
  const continuesExecutable = await (options.continuesExecutable ?? findContinuesExecutable)();
  if (continuesExecutable === null) return refuse(409, "continues_unavailable", "continues is not installed on this PC");
  let snapshot: Snapshot;
  try { snapshot = await (options.snapshot ?? sessionSnapshot)(); } catch (error) { return errorResponse(error); }
  if (!snapshot.workspaces.some((entry) => entry.workspace_id === workspaceId)) return refuse(404, "workspace_not_found", "no such workspace");
  const sourcePane = paneId === undefined ? undefined : snapshot.panes.find((pane) => pane.pane_id === paneId);
  if (paneId !== undefined) {
    if (sourcePane === undefined) return refuse(409, "stale_source", "the pane the session was asked for is gone");
    if (sourcePane.workspace_id !== workspaceId) return badRequest("pane_not_in_workspace", "pane_id must name a pane of the workspace");
  }
  let sourceAgent = session?.agent ?? (sourcePane ? resolveAgent(sourcePane).agent ?? null : null);
  let sessionId = session?.id ?? null;
  if (sessionId === null && sourcePane !== undefined) {
    if (sourceAgent) {
      sessionId = resumeSessionId(sourceAgent, sourcePane.agent_session);
      if (sessionId === null && sourceAgent === "codex" && sourcePane.agent_session?.kind === "path") {
        sessionId = rolloutThread(sourcePane.agent_session.value);
      }
    }
    if (sessionId === null || sourceAgent === null) {
      try {
        const transcript = await (options.paneTranscript ?? paneTranscript)(
          sourcePane.pane_id,
          options.stores?.codexHome,
          snapshot as SessionSnapshot,
          undefined,
          options.stores?.opencodeDb,
          options.stores?.hermesHome,
        );
        const fromTranscript = sessionFromTranscript(transcript);
        if (sourceAgent === null && fromTranscript.agent !== null) sourceAgent = fromTranscript.agent;
        if (sessionId === null && fromTranscript.id !== null) sessionId = fromTranscript.id;
      } catch (error) {
        if (!(error instanceof ConversationUnavailable) && !(error instanceof ConversationNotStarted)) throw error;
      }
    }
  }
  if (sourceAgent === null) return refuse(409, "no_session_id", "this pane has no agent session to continue");
  const sourceContinues = continuesTargetForAgent(sourceAgent);
  if (sourceContinues === null) return badRequest("unsupported_source", "continues does not support continuing from that agent");
  if (sourceContinues === continuesTarget || sourceAgent === targetKind) {
    return badRequest("same_agent", "choose a different agent to continue in");
  }
  if (sessionId === null || !CONTINUE_SESSION_ID.test(sessionId)) {
    return refuse(409, "no_session_id", "this pane has no saved session id yet to continue");
  }
  const cwd = (session?.cwd && session.cwd !== "" ? session.cwd : null)
    ?? (sourcePane?.foreground_cwd && sourcePane.foreground_cwd !== "" ? sourcePane.foreground_cwd : null)
    ?? (sourcePane?.cwd && sourcePane.cwd !== "" ? sourcePane.cwd : null)
    ?? workspaceFolder(snapshot, workspaceId);
  if (cwd === null) return refuse(409, "no_folder", "the workspace has no folder to open the new tab in");
  let claudeEnv: Record<string, string> | null = null;
  if (sourceAgent === "claude" && paneId !== undefined) {
    claudeEnv = await paneStore(paneId, options, { reportedClaude: sourcePane?.agent === "claude" }).then((found) => found?.store.env ?? null, () => null);
  }
  const tabs = options.tabs ?? { create: tabCreate, close: tabClose };
  if (run.late) return continueTimedOut();
  try {
    const created = await tabs.create({ workspaceId, cwd, ...(claudeEnv === null ? {} : { env: claudeEnv }) });
    const abandon = async () => { await tabs.close(created.tab.tab_id); return continueTimedOut(); };
    if (run.late) return await abandon();
    const launchOptions: ContinueLaunchOptions = {
      continuesExecutable,
      sessionId,
      targetKind,
      continuesTarget,
      cwd,
      ...(options.platform ? { platform: options.platform } : {}),
      ...(options.paneProcesses ? { paneProcesses: options.paneProcesses } : {}),
      ...(options.launchCheckMs !== undefined ? { shellTimeoutMs: options.launchCheckMs, startTimeoutMs: options.launchCheckMs } : {}),
    };
    const launched = await (options.continueLaunch ?? continueAgentLaunch)(created.root_pane.pane_id, launchOptions);
    if (run.late) return await abandon();
    if (!launched.agent_started) {
      if (launched.error.code === "agent_still_starting") {
        return jsonResponse({
          action: "created",
          workspace_id: created.tab.workspace_id,
          pane_id: created.root_pane.pane_id,
          ...launched,
        } satisfies SessionContinueResponse);
      }
      await tabs.close(created.tab.tab_id).catch(() => {});
      const status = launched.error.code === "other_machine" || launched.error.code === "agent_pane_busy" ? 409 : 502;
      return refuse(status, launched.error.code, launched.error.message);
    }
    return jsonResponse({
      action: "created",
      workspace_id: created.tab.workspace_id,
      pane_id: created.root_pane.pane_id,
      ...launched,
    } satisfies SessionContinueResponse);
  } catch (error) {
    return errorResponse(error);
  }
}

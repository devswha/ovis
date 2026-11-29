import { randomBytes } from "node:crypto";
import { HARNESS_LIMITS, answer, isRecord, refuse } from "../../../shared/harness-tool.ts";
import { parseVersion } from "../../../shared/agent-catalog.ts";
import { MAX_FIRST_MESSAGE_CHARS, hasNoControlCharacters } from "../../../shared/launch-rules.ts";
import type { SessionRef, SessionState } from "../../../shared/harness-contract.generated.ts";
import type { ConversationTurn } from "../../../shared/protocol.ts";
import type { Terminal } from "../../herdr-core/hc-api.generated.ts";
import { SPACE_LABEL, TAB_LABEL, WORKSPACE_NAME_LABEL } from "../../herdr-core/snapshot.ts";
import { newLayoutId, newShellLabels } from "../../herdr-core/layout-ops.ts";
import { WORKTREE_LABEL } from "../../herdr-core/worktrees.ts";
import type { TurnEvent } from "../../approvals/hub.ts";
import { receiptOf, type Ledger, type ToolChild } from "../ledger.ts";
import { PANE_RUN, type RunStore } from "../runs.ts";
import { untrusted } from "../turns.ts";
import type { FapCore } from "./core.ts";
import type { Launch, Refusal, SessionDriver } from "./driver.ts";

/** The label a FAP terminal session carries: its uid. The ledger, not the label, says whose it is. */
export const FAP_LABEL = "ovis.fap";
export const OWNER_LABEL = "ovis.owner";
/** the child's own run, which RunStore.reconcile finds again after a restart */
export const FAP_RUN_LABEL = "ovis.fap-run";
/**
 * What the terminal wire knows of each agent it may open for an agent caller (FAP design 1.10, open decision 4: only an
 * agent whose ordinary mode is pinned at launch). Claude Code: `--permission-mode default`, which its hook reports back
 * on every event, so a send is refused once the session's mode is another; `/`, `!` and `#` begin its own commands.
 */
const AGENTS: Record<string, { readonly binary: string; readonly modeArgs: readonly string[]; readonly mode: string; readonly refusePrefixes: readonly string[] }> = {
  claude: { binary: "claude", modeArgs: ["--permission-mode", "default"], mode: "default", refusePrefixes: ["/", "!", "#"] },
};
/** how long an opened TUI has to report its first status before the open fails */
const READY_MS = 45_000;
/** how long a turn hc reports ended may wait for the hook that ends it before the hc report alone ends it (weak) */
const HOOK_GRACE_MS = 15_000;
/** how long the hook's end waits for a second source (hc or the transcript) before it stands alone, as weak */
const CONFIRM_MS = 3_000;
/** how long a result whose end is known waits, in real time, for the transcript to hold the answer */
const ANSWER_GRACE_MS = 4_000;
const TICK_MS = 300;

export interface TerminalApprovals {
  launchArgs(kind: string, paneId: string, args: readonly string[] | undefined, version: string | null, cwd: string | null): string[] | undefined;
  rebind(from: string, to: string): void;
  held(paneId: string): readonly unknown[];
  toldMode(paneId: string): { mode: string; session: string } | null;
  toldSession(paneId: string, kind?: string): { session: string } | null;
}
interface TerminalDriverOptions {
  readonly core: FapCore;
  readonly ledger: Ledger;
  readonly runs: RunStore;
  readonly now: () => number;
  readonly address: string;
  readonly which: (binary: string) => string | null;
  readonly version: (executable: string, launch: { cwd: string; env: Record<string, string> }) => Promise<string | null>;
  readonly approvals: TerminalApprovals | null;
  /** the transcript turns Ovis's reader gives for a pane, newest last */
  readonly conversation: (paneId: string) => Promise<readonly ConversationTurn[]>;
  readonly answerGraceMs?: number;
}
const textOf = (turn: ConversationTurn) => turn.parts.flatMap(part => part.kind === "text" ? [part.text] : []).join("\n\n");
const sleep = (ms: number, signal: AbortSignal) => new Promise<void>(done => {
  const timer = setTimeout(done, ms);
  signal.addEventListener("abort", () => { clearTimeout(timer); done(); }, { once: true });
});

/**
 * The terminal wire (FAP design section 3): the agent's real TUI in an hc terminal, driven through hc's own input path.
 * A turn ends on facts only, ranked: the agent's hook for our prompt, its transcript entry, hc's OSC 7501 status. The
 * screen is never read for a turn's end.
 */
export class TerminalDriver implements SessionDriver {
  readonly wire = "terminal" as const;
  constructor(private readonly options: TerminalDriverOptions) {}
  opens(kind: string): boolean { return Object.hasOwn(AGENTS, kind) && this.options.which(AGENTS[kind]!.binary) !== null; }

  /** A turn the agent's hook told of, for the terminal it runs in. */
  hookTurn(paneId: string, turn: TurnEvent): void {
    const row = this.options.ledger.children.get(paneId);
    const open = row?.drive === "terminal" ? row.turns.at(-1) : undefined;
    const term = open?.term;
    // the row is written before anything is typed, and Claude may tell of the prompt before hc answers the send
    if (!row || !open || !term || open.end !== null) return;
    if (turn.turn === "began") { if (term.began === null && term.hook === null) term.began = turn.prompt ?? ""; }
    else if (term.began !== null && (term.began === "" || turn.prompt === null || turn.prompt === term.began)) { term.hook = turn.failed ? "failed" : "ended"; term.hook_at = this.options.now(); }
    else return;
    this.options.ledger.save();
  }

  async open({ run, kind, cwd, key, args, regranted }: Launch): Promise<ToolChild | Refusal> {
    const agent = AGENTS[kind];
    const executable = agent ? this.options.which(agent.binary) : null;
    if (!agent || !executable) return refuse("unsupported", "This agent cannot be opened in a terminal for an agent here.");
    const parent = await this.options.core.get(run.self);
    const placed = await this.place(args.place, parent);
    if ("error" in placed) { key.cancel(); return placed; }
    const env = { OVIS_AGENT_SOCKET: this.options.address, OVIS_AGENT_TOKEN_FILE: key.tokenFile };
    const output = await this.options.version(executable, { cwd, env });
    const changed = regranted();
    if (changed) { key.cancel(); return changed; }
    const version = output === null ? undefined : parseVersion(output, "reported") ?? undefined;
    const uid = randomBytes(8).toString("hex");
    const pending = `fap-${uid}`;
    const withHook = this.options.approvals?.launchArgs(kind, pending, [...agent.modeArgs], version ?? null, cwd);
    const hooked = withHook !== undefined && withHook.length > agent.modeArgs.length;
    const argv = [executable, ...(withHook ?? agent.modeArgs)];
    let terminal: Terminal;
    try {
      // no_notify: hc would otherwise type a note into the parent agent when this child ends
      terminal = await this.options.core.run({ argv, cwd, env, parent: run.self, no_notify: true,
        labels: { ...placed.labels, [FAP_LABEL]: uid, [FAP_RUN_LABEL]: key.id, [OWNER_LABEL]: "agent" } });
    } catch {
      key.cancel(); return refuse("start_failed", "herdr-core did not start the agent.");
    }
    this.options.approvals?.rebind(pending, terminal.address);
    const row: ToolChild = { run: key.id, parent: run.self, starter: run.id, harness: kind, ...(version && { version }), created: this.options.now(), drive: "terminal",
      principal: run.harness === PANE_RUN ? "pane" : "agent", id: uid, terminal: terminal.address, held: false, turns: [], place: placed.ref, hooked };
    if (typeof args.key === "string") this.options.runs.rememberStart(run.id, args.key, key.id);
    this.options.ledger.children.set(row.terminal, row); this.options.ledger.save();
    const deadline = this.options.now() + READY_MS;
    for (;;) {
      const now = await this.options.core.get(terminal.address);
      if (!now || now.finished_ms != null) break;
      if (now.reported && now.status && now.status.state !== "working") return row;
      if (this.options.now() > deadline) break;
      await Bun.sleep(TICK_MS);
    }
    await this.options.core.kill(terminal.address).catch(() => undefined);
    this.options.ledger.children.delete(row.terminal); this.options.ledger.save();
    key.cancel(); this.options.runs.forgetFailedStart(run.id, key.id);
    return refuse("start_failed", "The agent did not come up at its prompt.");
  }

  /** Where the child shows (FAP design 1.3). An agent caller places only inside its own workspace (open decision 11). */
  private async place(asked: unknown, parent: Terminal | null): Promise<{ labels: Record<string, string>; ref: SessionRef["place"] } | Refusal> {
    const labels = parent?.labels ?? {};
    const space = labels[SPACE_LABEL], tab = labels[TAB_LABEL];
    const own = space && tab ? { workspace_id: space, tab_id: tab } : null;
    if (asked === undefined || isRecord(asked) && asked.in === "parent") return { labels: {}, ref: own };
    if (!isRecord(asked) || asked.in === "other") return refuse("not_granted", "An agent places a child only inside its own workspace.");
    if (!space || asked.workspace !== space) return refuse("not_granted", "An agent places a child only inside its own workspace.");
    const name = typeof asked.name === "string" ? asked.name : undefined;
    if (typeof asked.tab === "string") {
      if (asked.tab !== tab) return refuse("bad_request", "Only the caller's own tab or a new tab can take the child.");
      return { labels: { [SPACE_LABEL]: space, [TAB_LABEL]: tab, ...(labels[WORKSPACE_NAME_LABEL] ? { [WORKSPACE_NAME_LABEL]: labels[WORKSPACE_NAME_LABEL] } : {}) }, ref: own };
    }
    const fresh = newLayoutId();
    const worktree: Record<string, string> = labels[WORKTREE_LABEL] ? { [WORKTREE_LABEL]: labels[WORKTREE_LABEL] } : {};
    return { labels: newShellLabels({ kind: "tab", space, tab: fresh, workspaceName: labels[WORKSPACE_NAME_LABEL] ?? "", worktree, ...(name && { name }) }), ref: { workspace_id: space, tab_id: fresh } };
  }

  async ready(row: ToolChild): Promise<boolean> {
    const t = await this.options.core.get(row.terminal);
    return !!t && t.finished_ms == null && t.labels[FAP_LABEL] === row.id;
  }
  ref(row: ToolChild): SessionRef {
    return { address: row.terminal, uid: row.id, drive: "terminal", tier: "B", real_tui: "attached", owner: "agent", place: row.place ?? null, machine: "local", harness: row.harness,
      ...(row.version && { version: row.version }), agent_session_id: this.options.approvals?.toldSession(row.terminal, row.harness)?.session ?? this.options.approvals?.toldMode(row.terminal)?.session ?? null, parent: row.parent, started_by: "agent" };
  }

  async state(row: ToolChild): Promise<SessionState> {
    const turn = row.turns.at(-1)?.n ?? null;
    const t = await this.options.core.get(row.terminal);
    if (!t || t.finished_ms != null) {
      const open = row.turns.at(-1);
      // the agent's program is gone: an open turn ends with it, which is a fact, not a reading
      if (open?.term && open.end === null && open.seq !== null) {
        open.end = "gone"; open.term.end_from = "terminal"; open.term.turn_end = "strong";
        this.options.ledger.save(); this.options.ledger.audit(row, "turn", open.n, "gone");
      }
      return { state: "gone", turn };
    }
    if (t.status?.state === "blocked") return { state: "waiting_human", turn, on: t.status.kind === "question" || t.status.kind === "auth" ? t.status.kind : "approval" };
    const open = row.turns.at(-1);
    if (open && open.end === null && open.seq !== null) return { state: (await this.settle(row, open, t)) ? "done" : "working", turn };
    if (t.status?.state === "working") return { state: "working", turn };
    return { state: open ? "done" : "idle", turn };
  }

  async send(row: ToolChild, args: Record<string, unknown>): Promise<object> {
    const agent = AGENTS[row.harness];
    const task = String(args.task);
    if (!agent) return refuse("unsupported", "This agent cannot be driven in a terminal.");
    if (row.held) return refuse("taken_over", "A person holds this session.");
    // what the TUI would read as its own command, or as more than one message, is never typed (FAP design 3.4)
    if (agent.refusePrefixes.some(p => task.trimStart().startsWith(p))) return refuse("bad_request", "A task may not begin with one of the agent's command characters.");
    if (!hasNoControlCharacters(task) || /[\r\n]/.test(task) || task.length > MAX_FIRST_MESSAGE_CHARS) return refuse("bad_request", "A terminal task is one line of at most 20000 characters with no control characters.");
    const t = await this.options.core.get(row.terminal);
    if (!t || t.finished_ms != null) return refuse("unknown_session", "The child has ended.");
    if (t.status?.state === "blocked" || (this.options.approvals?.held(row.terminal).length ?? 0) > 0) return refuse("waiting_human", "A person must answer the child first.");
    const key = typeof args.key === "string" ? args.key : null;
    const duplicate = key && row.turns.find(x => x.key === key);
    if (duplicate && duplicate.term && duplicate.term.text !== task) return refuse("bad_request", "This key was used for another task.");
    if (duplicate) return duplicate.seq === null ? refuse("unavailable", "Delivery of the original prompt is unconfirmed.")
      : answer("accepted", { session: row.terminal, accepted: true, turn_id: `${row.id}.${duplicate.n}`, key, duplicate: true });
    if (this.options.now() - row.created >= HARNESS_LIMITS.child_minutes * 60_000) return refuse("time_limit", "This child no longer takes new work.");
    const last = row.turns.at(-1);
    if (last && last.end === null && !(await this.settle(row, last, t))) return refuse("busy", "The child's turn is still running.");
    if (t.status?.state !== "idle" && t.status?.state !== "done") return refuse("busy", "The child is not at its prompt.");
    // a hook tells the mode with every prompt; once one began, a mode no hook tells (the hub restarted) is not a known one
    const told = this.options.approvals?.toldMode(row.terminal);
    if (told && told.mode !== agent.mode) return refuse("not_granted", "Child permission mode changed.");
    if (!told && this.options.approvals && row.turns.some(x => x.term?.began != null)) return refuse("not_granted", "The child's permission mode can no longer be confirmed.");
    const n = (last?.n ?? 0) + 1;
    const turn: ToolChild["turns"][number] = { key, n, seq: null, end: null, term: { base: t.turn ?? 0, at: this.options.now(), text: task, began: null, hook: null, ended_at: null } };
    row.turns.push(turn); this.options.ledger.save();
    let sent;
    try { sent = await this.options.core.send(row.terminal, task); }
    catch (error) {
      if (error instanceof Error && /is blocked/.test(error.message)) {
        row.turns = row.turns.filter(x => x !== turn); this.options.ledger.save();
        return refuse("waiting_human", "A person must answer the child first.");
      }
      return refuse("unavailable", "Delivery could not be confirmed. Read before sending again.");
    }
    turn.seq = sent.turn; this.options.ledger.save();
    const record = this.options.ledger.audit(row, "send", n);
    return answer("accepted", { session: row.terminal, accepted: true, turn_id: `${row.id}.${n}`, key, duplicate: false,
      receipt: receiptOf(record, "send", key, false, sent.started === true ? "started" : "typed") });
  }
  async answer(): Promise<object> { return refuse("unsupported", "A terminal child's questions are answered by a person in Ovis."); }

  async wait(row: ToolChild, ms: number, signal: AbortSignal): Promise<object> {
    const deadline = this.options.now() + ms;
    for (;;) {
      const state = await this.state(row);
      if (state.state !== "working" || this.options.now() >= deadline || signal.aborted) return answer("state", { session: row.terminal, state });
      await sleep(Math.min(TICK_MS, Math.max(0, deadline - this.options.now())), signal);
    }
  }

  async result(row: ToolChild, id: unknown): Promise<object> {
    const turn = id === undefined ? row.turns.at(-1) : row.turns.find(t => `${row.id}.${t.n}` === id);
    if (id !== undefined && !turn) return refuse("unknown_session", "Unknown turn.");
    const state = await this.state(row);
    if (!turn || turn.end === null || !turn.term || state.on) return answer("state", { session: row.terminal, state });
    const term = turn.term;
    let reply = await this.answerOf(row, turn);
    const deadline = Date.now() + (this.options.answerGraceMs ?? ANSWER_GRACE_MS);
    while (reply === null && Date.now() < deadline) {
      await Bun.sleep(TICK_MS);
      reply = await this.answerOf(row, turn);
    }
    return answer("result", { session: row.terminal, turn_id: `${row.id}.${turn.n}`, stop_reason: turn.end, end_from: term.end_from ?? "terminal", answer_from: reply === null ? null : "reader",
      turn_end: term.turn_end ?? "weak", fidelity: "derived", final_message: reply === null ? null : untrusted(row.terminal, reply),
      error: term.hook === "failed" ? untrusted(row.terminal, "The agent reported that the turn failed.") : null, usage: null, model: null });
  }

  async close(row: ToolChild): Promise<Refusal | null> {
    await this.options.core.kill(row.terminal);
    return null;
  }

  /**
   * Whether the open turn has ended, from the ranked sources of FAP design 3.2, writing the end once it has. While the
   * TUI itself reports `working` or a dialog, the turn runs, whatever a hook said (another Stop hook can keep it going).
   * The hook for our prompt with hc past our turn and at rest is strong; the hook alone is weak, only where hc has no
   * status to tell and after a moment for one to come; hc alone ends it (weak) only after the hook had its grace.
   */
  private async settle(row: ToolChild, turn: ToolChild["turns"][number], t: Terminal): Promise<boolean> {
    const term = turn.term;
    if (turn.end !== null) return true;
    if (!term || turn.seq === null) return false;
    const state = t.status?.state ?? null;
    if (state === "working" || state === "blocked") { term.ended_at = null; return false; }
    const hcEnded = (t.turn ?? 0) > term.base && (state === "idle" || state === "done");
    if (hcEnded && term.ended_at === null) term.ended_at = this.options.now();
    if (!hcEnded) term.ended_at = null;
    let end: { from: "hook" | "terminal"; strong: boolean } | null = null;
    if (term.hook !== null) {
      if (!hcEnded && (state !== null || this.options.now() - (term.hook_at ?? 0) < CONFIRM_MS)) return false;
      end = { from: "hook", strong: hcEnded };
    }
    // with the hook in, only the hook ends a turn: Claude tells no Stop while background work or a schedule goes on
    else if (!row.hooked && hcEnded && term.ended_at !== null && this.options.now() - term.ended_at >= HOOK_GRACE_MS) end = { from: "terminal", strong: false };
    if (!end) return false;
    turn.end = term.hook === "failed" ? "unknown" : "end_turn";
    term.end_from = end.from; term.turn_end = end.strong ? "strong" : "weak";
    this.options.ledger.save();
    this.options.ledger.audit(row, "turn", turn.n, turn.end);
    return true;
  }

  /**
   * The assistant's words after our own entry and before the next one, from the transcript; null when our entry is not
   * found. Ours is the first entry of our text written after we typed it and before our next turn was typed.
   */
  private async answerOf(row: ToolChild, turn: ToolChild["turns"][number]): Promise<string | null> {
    const term = turn.term;
    if (!term) return null;
    let turns: readonly ConversationTurn[];
    try { turns = await this.options.conversation(row.terminal); } catch { return null; }
    const until = row.turns.find(t => t.n > turn.n)?.term?.at ?? Infinity;
    const at = turns.findIndex(entry => {
      const ts = entry.ts === null ? NaN : Date.parse(entry.ts);
      return entry.role === "user" && ts >= term.at && ts < until && textOf(entry).trim() === term.text.trim();
    });
    if (at < 0) return null;
    const words: string[] = [];
    for (const entry of turns.slice(at + 1)) {
      if (entry.role === "user") break;
      const text = textOf(entry);
      if (text) words.push(text);
    }
    return words.length ? words.join("\n\n") : null;
  }
}

import { closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readFileSync, readSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import type { HerdrPane, OmoTask } from "../shared/protocol.ts";
import { paneProcessInfo } from "./herdr/client.ts";
import { processEnviron } from "./omo.ts";
import { isPiProcess, piTranscriptPath, piUnwrittenHeaderId } from "./pi.ts";
import { processAlive, processStartLowerBound } from "./process-start.ts";

/**
 * The background runs of the `pi-subagents` extension (seen on 0.90.0), read from the files it
 * keeps for them: `<temp root>/async-subagent-runs/<run id>/status.json`, which names the parent
 * session (`sessionId`: its file, or its bare id when it is not saved), the run's state, and the
 * pid of the runner that does the work. Its docs ask a host to judge a run by that pid, never by
 * the file's age, and to match the session in both forms. Only the files are read: nothing is
 * installed into pi, nothing is asked of it, and a run is never stopped or steered from here.
 */
const MAX_RUNS = 256;
const MAX_STATUS_BYTES = 256 * 1024;
const MAX_LISTED = 50;
/** a runner started this long after its run began is another process that took the pid */
const PID_SLACK_MS = 60_000;
/** a run that names no runner (queued, or older) counts as live this long after its last word */
const NO_PID_LIVE_MS = 3_600_000;
const READ_FLAGS = constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0);

export interface PiRun {
  id: string;
  session: string | null;
  state: string;
  pid: number | null;
  bootId: string | null;
  startedAt: number | null;
  endedAt: number | null;
  lastUpdate: number | null;
  title: string | null;
  agents: string[];
  model: string | null;
  turns: number | null;
  toolCalls: number | null;
}

type Row = Record<string, unknown>;
const row = (value: unknown): Row => typeof value === "object" && value !== null && !Array.isArray(value) ? value as Row : {};
const text = (value: unknown): string | null => typeof value === "string" && value.trim() !== "" ? value.trim() : null;
const count = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;

/** pi-subagents' own rule for its temp folder's name: `uid-<n>` where there are uids, else the user's name. */
function scope(value: (name: string) => string | undefined, uid: number | undefined): string {
  if (uid !== undefined) return `uid-${uid}`;
  const clean = (raw: string) => raw.trim().replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "unknown";
  for (const name of ["USERNAME", "USER", "LOGNAME"]) { const found = value(name); if (found) return `user-${clean(found)}`; }
  const home = value("USERPROFILE") ?? value("HOME");
  return home ? `home-${clean(home)}` : "shared";
}

/**
 * Where a pi with this environment keeps its runs: `PI_SUBAGENTS_TEMP_ROOT`, else its temp
 * folder (Node's rule) and the scope. `environ` null: this server's own, for a pi whose
 * environment cannot be read (macOS, Windows), which shares the user's temp folder.
 */
export function piSubagentRunsDir(environ: readonly string[] | null): string {
  const value = (name: string): string | undefined => (environ === null ? process.env[name] : environ.find((word) => word.startsWith(`${name}=`))?.slice(name.length + 1)) || undefined;
  const configured = value("PI_SUBAGENTS_TEMP_ROOT")?.trim();
  if (configured) return join(resolve(configured), "async-subagent-runs");
  let temp = tmpdir();
  if (environ !== null) {
    temp = process.platform === "win32"
      ? (value("TEMP") ?? value("TMP") ?? `${value("SystemRoot") ?? value("windir") ?? "C:\\Windows"}\\temp`).replace(/(?<!:)\\+$/, "")
      : (value("TMPDIR") ?? value("TMP") ?? value("TEMP") ?? "/tmp").replace(/(?<=.)\/+$/, "");
  }
  return join(temp, `pi-subagents-${scope(value, process.getuid?.())}`, "async-subagent-runs");
}

function readStatus(path: string): Row | null {
  let fd: number;
  try { fd = openSync(path, READ_FLAGS); } catch { return null; }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_STATUS_BYTES) return null;
    const buffer = Buffer.alloc(stat.size);
    let got = 0;
    while (got < stat.size) {
      const read = readSync(fd, buffer, got, stat.size - got, got);
      if (read <= 0) break;
      got += read;
    }
    const parsed = JSON.parse(buffer.subarray(0, got).toString("utf8")) as unknown;
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? parsed as Row : null;
  } catch { return null; } finally { closeSync(fd); }
}

/** A folder only this user owns: anyone may make one in a shared temp folder. */
function ownFolder(path: string, uid: number | undefined): boolean {
  try {
    const stat = lstatSync(path);
    return stat.isDirectory() && (uid === undefined || stat.uid === uid);
  } catch { return false; }
}

export function piRun(id: string, status: Row): PiRun {
  const steps = Array.isArray(status.steps) ? status.steps.map(row) : [];
  const first = steps[0] ?? {};
  const agents = [...new Set(steps.map((step) => text(step.agent)).filter((agent) => agent !== null))];
  const sum = (key: string) => steps.reduce<number | null>((total, step) => count(step[key]) === null ? total : (total ?? 0) + count(step[key])!, null);
  return {
    id: text(status.runId) ?? id,
    session: text(status.sessionId),
    state: text(status.state) ?? "unknown",
    pid: typeof status.pid === "number" && Number.isSafeInteger(status.pid) && status.pid > 0 ? status.pid : null,
    bootId: text(status.bootId),
    startedAt: count(status.startedAt),
    endedAt: count(status.endedAt),
    lastUpdate: count(status.lastUpdate),
    title: text(first.label) ?? text(first.sessionName) ?? text(status.label) ?? null,
    agents,
    model: text(first.model) ?? text(first.launchModel),
    turns: count(status.turnCount) ?? sum("turnCount"),
    toolCalls: count(status.toolCount) ?? sum("toolCount"),
  };
}

/**
 * The runs in `dir`, at most MAX_RUNS folders of them, each read again only when its file
 * changed (`cache`, which drops the folders that went). Nothing at all where the folder is not
 * this user's own.
 */
export function readPiRuns(dir: string, cache = new Map<string, { stamp: string; run: PiRun | null }>()): PiRun[] {
  if (!ownFolder(dir, process.getuid?.())) { cache.clear(); return []; }
  let names: string[];
  try { names = readdirSync(dir).filter((name) => !name.startsWith(".")).slice(0, MAX_RUNS); } catch { return []; }
  const seen = new Set(names);
  for (const name of cache.keys()) if (!seen.has(name)) cache.delete(name);
  const runs: PiRun[] = [];
  for (const name of names) {
    const path = join(dir, name, "status.json");
    let stamp: string;
    try { const stat = lstatSync(path); stamp = `${stat.ino}:${stat.size}:${stat.mtimeMs}`; } catch { cache.delete(name); continue; }
    let known = cache.get(name);
    if (known?.stamp !== stamp) {
      const status = readStatus(path);
      known = { stamp, run: status === null ? null : piRun(name, status) };
      cache.set(name, known);
    }
    if (known.run !== null) runs.push(known.run);
  }
  return runs;
}

let bootIdRead: string | null | undefined;
function currentBootId(): string | null {
  if (bootIdRead !== undefined) return bootIdRead;
  try { bootIdRead = process.platform === "linux" ? readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim() || null : null; } catch { bootIdRead = null; }
  return bootIdRead;
}

export interface RunChecks { alive: (pid: number) => boolean; startOf: (pid: number) => number | null; bootId: string | null }
const systemChecks = (): RunChecks => ({ alive: processAlive, startOf: processStartLowerBound, bootId: currentBootId() });

/**
 * Whether a run still works: queued or running, with its runner alive, on this boot, and not a
 * later process that took the pid. A run that names no runner counts for NO_PID_LIVE_MS after
 * its last word.
 */
export function piRunLive(run: PiRun, now: number, checks: RunChecks = systemChecks()): boolean {
  if (run.state !== "queued" && run.state !== "running") return false;
  if (run.pid === null) return now - (run.lastUpdate ?? run.startedAt ?? 0) < NO_PID_LIVE_MS;
  if (run.bootId !== null && checks.bootId !== null && run.bootId !== checks.bootId) return false;
  if (!checks.alive(run.pid)) return false;
  const started = checks.startOf(run.pid);
  return started === null || run.startedAt === null || started <= run.startedAt + PID_SLACK_MS;
}

/** The runs of the session whose file is `path`, which pi-subagents names by that file or, unsaved, by its id. */
export function sessionRuns(runs: readonly PiRun[], path: string): PiRun[] {
  const names = new Set([path]);
  try { names.add(realpathSync(path)); } catch {}
  const id = piUnwrittenHeaderId(path);
  if (id !== null) names.add(id);
  return runs.filter((run) => run.session !== null && names.has(run.session));
}

const iso = (ms: number | null): string | null => ms === null ? null : new Date(ms).toISOString();

/** The session's runs as the task list has them: those that run first, then the newest, MAX_LISTED in all. */
export function piSubagentTasks(runs: readonly PiRun[], now: number, checks: RunChecks = systemChecks()): OmoTask[] {
  const tasks = runs.map((run): OmoTask => {
    const live = piRunLive(run, now, checks);
    const status: OmoTask["status"] = live ? "running"
      : run.state === "queued" || run.state === "running" ? "lost"
      : run.state === "complete" ? "completed"
      : run.state === "paused" || run.state === "stopped" ? "cancelled" : "failed";
    return {
      id: run.id,
      title: run.title ?? (run.agents.join(" → ") || run.id),
      category: run.agents.length > 0 ? run.agents.join(", ") : null,
      model: run.model,
      status,
      started_at: iso(run.startedAt),
      ended_at: live ? null : iso(run.endedAt),
      turns: run.turns,
      tool_calls: run.toolCalls,
      tokens: null,
      detail_kind: null,
    };
  });
  const order = (task: OmoTask) => (task.status === "running" ? 1 : 0);
  return tasks.sort((a, b) => order(b) - order(a) || (b.started_at ?? "").localeCompare(a.started_at ?? "")).slice(0, MAX_LISTED);
}

/**
 * The pi session a pane runs and where its runs are kept: the session as the conversation reads it
 * (`piTranscriptPath`), the folder from the environment of the pane's one pi process where that
 * can be read. `owner`: that process, so another pi in the pane is looked up again.
 */
export async function resolvePiRuns(pane: HerdrPane): Promise<{ path: string; started: null; owner: string | null; runs: string } | null> {
  const info = await paneProcessInfo(pane.pane_id).catch(() => null);
  const processes = info?.foreground_processes ?? [];
  const found = await piTranscriptPath(pane.pane_id, undefined, { processes });
  if (found === null || !("path" in found)) return null;
  const pis = processes.filter((entry) => typeof entry.pid === "number" && entry.argv?.length && isPiProcess(entry.argv));
  const pid = pis.length === 1 ? pis[0]!.pid! : null;
  return { path: found.path, started: null, owner: pid === null ? null : String(pid), runs: piSubagentRunsDir(pid === null ? null : processEnviron(pid)) };
}

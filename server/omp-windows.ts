import { lstatSync, opendirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { windowsFileUsers } from "./windows-restart-manager.ts";
import type { OmpRoute } from "./omp.ts";

/** An oversized or partly unread store is not a complete set of candidate transcripts. */
function candidates({ sessions, depth }: OmpRoute["layout"]): string[] | null {
  const files: string[] = [];
  let entries = 0;
  function walk(path: string, levels: number): boolean {
    const dir = opendirSync(path);
    try {
      for (let entry = dir.readSync(); entry; entry = dir.readSync()) {
        if (++entries > 8192) return false;
        if (levels > 1 && entry.isDirectory() && !walk(join(path, entry.name), levels - 1)) return false;
        if (levels === 1 && entry.isFile() && entry.name.endsWith(".jsonl")) {
          if (files.length >= 1024) return false;
          files.push(join(path, entry.name));
        }
      }
      return true;
    } finally { dir.closeSync(); }
  }
  return walk(realpathSync(sessions), depth) ? files : null;
}

function fileId(path: string): string | null {
  const stat = lstatSync(path, { bigint: true });
  return stat.isFile() ? `${stat.dev}:${stat.ino}` : null;
}

/**
 * One RM session tests the whole store. Its answer is a union, so split only positive batches
 * until a single file names its holder. No directory, mtime, or batch alone identifies a session.
 * RM's start time is in 100ns ticks since 1601; a holder born since herdr was asked is a reused
 * PID, not the pane's process. Refuse a partial scan, and recheck held files after the last yield.
 */
export async function windowsOmpHeld(route: OmpRoute, holders = windowsFileUsers): Promise<OmpRoute> {
  const unknown = { ...route, openFilesOf: () => null };
  if (route.askedAt === undefined) return unknown;
  const before = BigInt(route.askedAt + 11_644_473_600_000) * 10_000n;
  const births = new Map<number, bigint>();
  const files = new Map<number, string[]>();
  const identities = new Map<string, string>();
  const deadline = performance.now() + 3000;
  let queries = 0;
  function owners(paths: string[]) {
    if (++queries > 64 || performance.now() >= deadline) return null;
    const matched = holders(paths)?.filter(user => route.pids.includes(user.pid));
    if (!matched) return null;
    for (const { pid, started } of matched) {
      const sampled = births.get(pid);
      if (started <= 0n || started >= before || (sampled !== undefined && sampled !== started)) return null;
      births.set(pid, started);
    }
    return matched;
  }
  async function scan(paths: string[]): Promise<boolean> {
    if (!paths.length) return true;
    await setImmediate();
    const one = paths.length === 1 ? paths[0] : undefined;
    const id = one === undefined ? null : fileId(one);
    const held = owners(paths);
    if (held === null) return false;
    if (!held.length) return true;
    if (one !== undefined) {
      if (id === null || fileId(one) !== id) return false;
      identities.set(one, id);
      for (const { pid } of held) {
        const previous = files.get(pid) ?? [];
        previous.push(one);
        files.set(pid, previous);
      }
      return true;
    }
    const half = Math.ceil(paths.length / 2);
    return await scan(paths.slice(0, half)) && await scan(paths.slice(half));
  }
  try {
    const paths = candidates(route.layout);
    if (!paths || !await scan(paths)) return unknown;
    for (const [pid, names] of files) {
      for (const name of names) {
        if (!owners([name])?.some(user => user.pid === pid) || fileId(name) !== identities.get(name)) return unknown;
      }
    }
    return { ...route, openFilesOf: pid => files.get(pid) ?? [], heldIdentityOf: path => identities.get(path) };
  } catch { return unknown; } // Missing directory, vanished file, or unavailable Restart Manager.
}

import { expect, it, spyOn } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as herdr from "./herdr/client.ts";
import { ompTranscriptPath } from "./conversation.ts";
import { ompHeldOpen, ompPaneRoute, ompRouteTranscript } from "./omp.ts";

it("binds only the JSONL held by the Windows pane's own omp, never its newer same-cwd sibling", async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "omp-win-")));
  const dir = join(root, "sessions");
  const own = join(dir, "a.jsonl"), other = join(dir, "b.jsonl");
  const pid = 7431;
  const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
  const sample = spyOn(herdr, "paneProcessInfo").mockResolvedValue({
    pane_id: "t1", shell_pid: 7430, foreground_process_group_id: pid,
    foreground_processes: [{ name: "omp.exe", pid, argv: ["omp.exe", "--session-dir", dir], argv0: "omp.exe", cwd: root, cmdline: null }],
  });
  try {
    mkdirSync(dir);
    for (const file of [own, other]) writeFileSync(file, JSON.stringify({ type: "session", version: 3, cwd: root }) + "\n");
    Object.defineProperty(process, "platform", { value: "win32" });
    const route = await ompPaneRoute("t1");
    const resolve = async (held: string[], started: bigint) => {
      if (!route || route === "unproved") return null;
      const listed = await ompHeldOpen(route, true, (paths) => [
        ...(paths.some(path => held.includes(path)) ? [{ pid, started }] : []),
        ...(paths.includes(other) ? [{ pid: pid + 1, started }] : []),
      ]);
      return ompRouteTranscript(listed, root);
    };
    const before = BigInt(Date.now() - 60_000 + 11_644_473_600_000) * 10_000n;
    expect(await resolve([own], before)).toBe(own);
    expect(await resolve([], before)).toBeNull();
    expect(await resolve([own, other], before)).toBeNull();
    expect(await resolve([own], before + 1_200_000_000n)).toBeNull();
    if (!route || route === "unproved") throw new Error("expected a Windows candidate layout");
    const replaced = await ompHeldOpen(route, true, paths =>
      paths.includes(own) ? [{ pid, started: paths.length === 1 ? before + 1n : before }] : []);
    expect(ompRouteTranscript(replaced, root)).toBeNull();
    const failed = await ompHeldOpen(route, true, paths => paths[0] === other ? null : [{ pid, started: before }]);
    expect(ompRouteTranscript(failed, root)).toBeNull();
    const swapped = await ompHeldOpen(route, true, paths => {
      if (paths.length === 1 && paths[0] === own) {
        renameSync(own, join(dir, "previous"));
        writeFileSync(own, JSON.stringify({ type: "session", cwd: root }));
      }
      return paths.includes(own) ? [{ pid, started: before }] : [];
    });
    expect(ompRouteTranscript(swapped, root)).toBeNull();
  } finally {
    Object.defineProperty(process, "platform", platform);
    sample.mockRestore();
    rmSync(root, { recursive: true, force: true });
  }
});

it("keeps a herdr-reported Windows profile transcript when the process supplies no argv", async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "omp-win-report-")));
  const dir = join(home, ".omp", "profiles", "work", "agent", "sessions", "project");
  const path = join(dir, "reported.jsonl");
  const profile = process.env["USERPROFILE"];
  const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
  const sample = spyOn(herdr, "paneProcessInfo").mockResolvedValue({ pane_id: "t1", foreground_processes: [{ pid: 7431, name: "omp.exe" }] });
  const agent = spyOn(herdr, "agentGet").mockResolvedValue({
    agent_status: "idle", focused: true, pane_id: "t1", revision: 1, tab_id: "t1", terminal_id: "t1", workspace_id: "w1",
    agent_session: { agent: "omp", kind: "path", value: path, source: "integration" },
  });
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path, JSON.stringify({ type: "session", cwd: home }));
    process.env["USERPROFILE"] = home;
    Object.defineProperty(process, "platform", { value: "win32" });
    expect((await ompTranscriptPath("t1", home)).path).toBe(path);
  } finally {
    Object.defineProperty(process, "platform", platform);
    if (profile === undefined) delete process.env["USERPROFILE"]; else process.env["USERPROFILE"] = profile;
    agent.mockRestore();
    sample.mockRestore();
    rmSync(home, { recursive: true, force: true });
  }
});

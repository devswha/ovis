import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { launchPlan, probeHost } from "./launch-plan.ts";
import { dropOtherReleases, handOver } from "./launcher-updates.ts";
import { MARKER } from "./profile-marker.ts";
import { runtimeFile } from "./herdr-core/runtime-file.ts";
import { updateStateDir } from "./update-state.ts";

let scratch: string;
beforeEach(() => { scratch = realpathSync(mkdtempSync(join(tmpdir(), "ovis-launch-plan-"))); });
afterEach(() => rmSync(scratch, { recursive: true, force: true }));

describe("launchPlan", () => {
  it("runs a checkout that is no git checkout from itself, with the supervisor's settings and the checkout's own lock", async () => {
    const root = join(scratch, "root");
    const state = join(scratch, "state");
    mkdirSync(root);
    const plan = await launchPlan({ OVIS_SOURCE_ROOT: root, OVIS_STATE_DIR: state, PORT: "7400", HOST: "0.0.0.0", HERDR_SOCKET: join(scratch, "herdr.sock") }, "linux");
    if (typeof plan === "string") throw new Error(plan);
    const updates = updateStateDir(root, 7400, state);
    expect(plan.state_dir).toBe(updates);
    expect(plan.lock).toBe(join(updates, "launcher.lock"));
    expect(plan.probe).toBe("127.0.0.1:7400");
    expect(plan.herdr).toBe(join(scratch, "herdr.sock"));
    expect(plan.argv).toEqual([process.execPath, "server/index.ts"]);
    expect(plan.env).toEqual({ OVIS_MANAGED: "1", OVIS_RUNTIME_SWITCH: "1", OVIS_LAUNCHER: "1", OVIS_STATE_DIR: state, OVIS_SOURCE_ROOT: root, HERDR_SOCKET: join(scratch, "herdr.sock") });
    expect(plan.release).toEqual({ directory: root, revision: "" });
    expect(plan.source).toEqual({ directory: root, revision: "" });
  });

  it("runs and updates the checkout when started from an installed release's own folder", async () => {
    const git = (cwd: string, ...args: string[]) => {
      const run = spawnSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid" } });
      if (run.status !== 0) throw new Error(run.stderr);
      return run.stdout.trim();
    };
    const root = join(scratch, "checkout");
    const state = join(scratch, "state");
    mkdirSync(root);
    git(root, "init", "-q", "-b", "main");
    git(root, "commit", "-q", "--allow-empty", "-m", "one");
    // as server/updater.ts installs one: a clone of the checkout in the checkout's state dir
    const install = (checkout: string) => {
      const release = join(updateStateDir(checkout, 7400, state), "release-AbC123");
      mkdirSync(release, { recursive: true });
      git(release, "clone", "--quiet", "--no-checkout", "--no-hardlinks", checkout, ".");
      git(release, "checkout", "--quiet", "--detach", git(checkout, "rev-parse", "HEAD"));
      return release;
    };
    const release = install(root);
    const revision = git(root, "rev-parse", "HEAD");
    writeFileSync(join(updateStateDir(root, 7400, state), "current.json"), JSON.stringify({ directory: release, revision, source_revision: revision }));
    const env = { OVIS_STATE_DIR: state, PORT: "7400", HERDR_SOCKET: join(scratch, "herdr.sock") };
    const plan = await launchPlan({ ...env, OVIS_SOURCE_ROOT: release }, "linux");
    if (typeof plan === "string") throw new Error(plan);
    expect(plan.env.OVIS_SOURCE_ROOT).toBe(root);
    expect(plan.state_dir).toBe(updateStateDir(root, 7400, state));
    expect(plan.release).toEqual({ directory: release, revision });
    expect(plan.source).toEqual({ directory: root, revision });

    // one whose checkout is gone, or whose state dir is named after another port, is run as it is
    const gone = join(scratch, "gone");
    mkdirSync(gone);
    git(gone, "init", "-q");
    git(gone, "commit", "-q", "--allow-empty", "-m", "one");
    const orphan = install(gone);
    rmSync(join(gone, ".git"), { recursive: true });
    const alone = await launchPlan({ ...env, OVIS_SOURCE_ROOT: orphan }, "linux");
    if (typeof alone === "string") throw new Error(alone);
    expect(alone.env.OVIS_SOURCE_ROOT).toBe(orphan);
    const elsewhere = await launchPlan({ ...env, PORT: "7401", OVIS_SOURCE_ROOT: release }, "linux");
    if (typeof elsewhere === "string") throw new Error(elsewhere);
    expect(elsewhere.env.OVIS_SOURCE_ROOT).toBe(release);
  });

  it("refuses, for a launcher that took over with a release, a plan naming the checkout instead, and falls back to that release only", async () => {
    const root = join(scratch, "root");
    mkdirSync(root);
    const env = { OVIS_SOURCE_ROOT: root, OVIS_STATE_DIR: join(scratch, "state"), PORT: "7400" };
    expect(await launchPlan({ ...env, OVIS_LAUNCHER_RELEASE: join(scratch, "release-x") }, "linux")).toContain("runs only the release it took over with");
    const plan = await launchPlan({ ...env, OVIS_LAUNCHER_RELEASE: root }, "linux");
    if (typeof plan === "string") throw new Error(plan);
    expect(plan.source).toEqual(plan.release);
  });

  it("names herdr's socket as the named pipe Windows reaches it at", async () => {
    const plan = await launchPlan({ OVIS_SOURCE_ROOT: scratch, OVIS_STATE_DIR: join(scratch, "state"), HERDR_SOCKET: "C:\\Users\\me\\AppData\\Roaming\\herdr\\herdr.sock" }, "win32");
    if (typeof plan === "string") throw new Error(plan);
    expect(plan.herdr).toEndWith("herdr.sock");
    expect(plan.herdr).toStartWith("\\\\.\\pipe\\");
  });

  it("refuses a machine profile's state folder, as the supervisor does, and starts nothing there", async () => {
    const state = join(scratch, "state");
    mkdirSync(state);
    writeFileSync(join(state, MARKER), JSON.stringify({ profile: "machine" }));
    const plan = await launchPlan({ OVIS_SOURCE_ROOT: scratch, OVIS_STATE_DIR: state });
    expect(plan).toContain("is a machine profile's");
  });

  it("asks a server bound to every address at loopback, and an IPv6 one in brackets", () => {
    expect(probeHost("0.0.0.0")).toBe("127.0.0.1");
    expect(probeHost("::")).toBe("[::1]");
    expect(probeHost("fd7a:115c::1")).toBe("[fd7a:115c::1]");
    expect(probeHost("100.64.0.1")).toBe("100.64.0.1");
  });
});

describe("launch-plan restore-runtime", () => {
  const restore = (state: string, id: string) => Bun.spawnSync([process.execPath, join(import.meta.dir, "launch-plan.ts"), "restore-runtime", id], {
    env: { ...process.env, OVIS_STATE_DIR: state, OVIS_SOURCE_ROOT: scratch, PORT: "7401" }, stdout: "pipe", stderr: "pipe",
  }).exitCode;

  it("puts back the runtime from before the switch it names, and nothing for another switch", () => {
    const state = join(scratch, "state");
    mkdirSync(state);
    const file = join(state, runtimeFile(7401));
    writeFileSync(file, JSON.stringify({ runtime: "herdr-core", previous: "herdr", id: "switch-1" }));
    expect(restore(state, "switch-0")).toBe(1);
    expect(JSON.parse(readFileSync(file, "utf8")).runtime).toBe("herdr-core");
    expect(restore(state, "switch-1")).toBe(0);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ runtime: "herdr", previous: null });
  });
});

describe("dropOtherReleases", () => {
  it("keeps the release running and the one before it, and removes the others and nothing else", () => {
    const names = ["release-running", "release-before", "release-failed", "release-older", "other"];
    for (const name of names) mkdirSync(join(scratch, name));
    writeFileSync(join(scratch, "current.json"), "{}");
    dropOtherReleases(scratch, [join(scratch, "release-running"), join(scratch, "release-before")]);
    expect(readdirSync(scratch).sort()).toEqual(["current.json", "other", "release-before", "release-running"]);
  });
});

describe("handOver", () => {
  const release = { directory: "/state/release-x", revision: "a".repeat(40), source_revision: "b".repeat(40) };
  const own = process.send;
  afterEach(() => { process.send = own; });

  it("asks the launcher to run the release, and fails with its reason when it refuses", async () => {
    const sent: unknown[] = [];
    process.send = (message: unknown) => { sent.push(message); return true; };
    const handed = handOver(release);
    expect(sent).toEqual([{ type: "activate", release }]);
    process.emit("message", { type: "activate-refused", error: "not a release" }, undefined);
    await expect(handed).rejects.toThrow("The launcher did not start the update: not a release");
  });

  it("fails at once when the launcher is gone", async () => {
    process.send = () => false;
    await expect(handOver(release)).rejects.toThrow("The launcher is gone");
  });
});

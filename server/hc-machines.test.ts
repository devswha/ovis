import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "./index.ts";
import { MachineManager } from "./machines.ts";
import type { CompletionTracker } from "./completion.ts";
import type { HcMachine, MachineBridge } from "./herdr-core/machine-bridge.ts";
import type { PushService } from "./push.ts";

const cleanups: (() => void)[] = [];
afterEach(() => { for (const cleanup of cleanups.splice(0).reverse()) cleanup(); });

function connected(manager: MachineManager, name: string): Promise<void> {
  const ready = () => manager.list().some((pc) => pc.name === name && pc.state === "connected");
  if (ready()) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = manager.subscribe(() => { if (ready()) { stop(); resolve(); } });
    cleanups.push(stop);
  });
}

async function fixture(drain: Promise<void> = Promise.resolve()) {
  const dir = mkdtempSync(join(tmpdir(), "ovis-hc-machines-"));
  const manager = new MachineManager(dir, {} as PushService, {} as CompletionTracker, async () => { throw new Error("isolated local offline"); });
  const observe = spyOn(manager as unknown as { observe(runtime: { machine: { state: string } }): Promise<void> }, "observe").mockImplementation(async (runtime) => { runtime.machine.state = "connected"; });
  const events: string[] = [];
  const start = async (machine: Pick<HcMachine, "id" | "name">): Promise<MachineBridge> => {
    events.push(`start ${machine.name}`);
    return { endpoint: { url: "http://127.0.0.1:1", token: "t" }, exited: new Promise(() => {}), stop: async () => { events.push(`stop ${machine.name}`); await drain; } };
  };
  const initial = Promise.resolve<HcMachine[]>([]);
  manager.watchHcMachines(() => initial, start, 3_600_000);
  await initial;
  cleanups.push(() => { manager.stop(); observe.mockRestore(); rmSync(dir, { recursive: true, force: true }); });
  return { manager, events, dir };
}

const lab: HcMachine = { id: "a32c7763ba582b75", name: "lab", target: "ricardo@lab.tail1e211e.ts.net", host: "lab", connected: true, why: null };

describe("herdr-core's machines as PCs (#2497)", () => {
  it("publishes and clears a core PC's logout warning in the roster", async () => {
    const { manager } = await fixture();
    const warnings: unknown[] = [];
    const unsubscribe = manager.subscribe((event) => {
      if (event.type === "machines") warnings.push(event.machines.find((pc) => pc.kind === "hc")?.logout_warning);
    });
    try {
      const away = { ...lab, connected: false };
      manager.syncHcMachines([away]);
      manager.syncHcMachines([{ ...away, logoutWarning: { linger_user: "remote-user" } }]);
      manager.syncHcMachines([away]);
      expect(warnings).toEqual([undefined, undefined, { linger_user: "remote-user" }, undefined]);
    } finally {
      unsubscribe();
    }
  });
  it("waits for a connected machine bridge to drain on shutdown", async () => {
    const drain = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const drained = drain.promise.then(async () => {
      await finish.promise;
      return "bridge";
    });
    const { manager, events } = await fixture(drained.then(() => undefined));
    try {
      manager.syncHcMachines([lab]);
      await connected(manager, "lab");
      const stopping = manager.stop().then(() => "manager");
      expect(events).toEqual(["start lab", "stop lab"]);
      const first = Promise.race([drained, stopping]);
      drain.resolve();
      finish.resolve();
      expect(await first).toBe("bridge");
      await stopping;
    } finally {
      drain.resolve();
      finish.resolve();
      await manager.stop();
    }
  });

  it("stops without waiting for a machine bridge that has not answered yet", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ovis-hc-machines-"));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    const manager = new MachineManager(dir, {} as PushService, {} as CompletionTracker, async () => { throw new Error("isolated local offline"); });
    const starting = Promise.withResolvers<void>();
    // a bridge that never reports ready: only the stop's abort ends its start
    const initial = Promise.resolve<HcMachine[]>([]);
    manager.watchHcMachines(() => initial, (_machine, signal) => {
      starting.resolve();
      return new Promise<MachineBridge>((_resolve, reject) => { signal?.addEventListener("abort", () => reject(new Error("stopped")), { once: true }); });
    }, 3_600_000);
    await initial;
    manager.syncHcMachines([lab]);
    await starting.promise;
    await manager.stop();
  }, 5_000);

  it("drains the old bridge before opening the same machine under a new name", async () => {
    const drain = Promise.withResolvers<void>();
    const { manager, events } = await fixture(drain.promise);
    try {
      manager.syncHcMachines([lab]);
      await connected(manager, "lab");
      manager.syncHcMachines([{ ...lab, name: "renamed" }]);
      expect(events).toEqual(["start lab", "stop lab"]);
      drain.resolve();
      await connected(manager, "renamed");
      expect(events).toEqual(["start lab", "stop lab", "start renamed"]);
    } finally {
      drain.resolve();
      await manager.stop();
    }
  });

  it("shows each machine of the core as a PC of its own, which starts its server and is never saved here", async () => {
    const { manager, events, dir } = await fixture();
    manager.syncHcMachines([lab]);
    await connected(manager, "lab");
    expect(manager.list()[1]).toMatchObject({ id: "hc-a32c7763ba582b75", name: "lab", kind: "hc", state: "connected" });
    expect(events).toEqual(["start lab"]);
    expect(() => manager.patch("hc-a32c7763ba582b75", { name: "x" })).toThrow("hc machine");
    expect(() => manager.remove("hc-a32c7763ba582b75")).toThrow("hc machine");
    (manager as unknown as { persist(): void }).persist();
    const saved = join(dir, "machines.json");
    expect(existsSync(saved) ? JSON.parse(readFileSync(saved, "utf8")) : []).toEqual([]);
  });

  it("follows the machine: away, back, renamed (its terminals' addresses change) and removed", async () => {
    const { manager, events } = await fixture();
    manager.syncHcMachines([lab]);
    await connected(manager, "lab");
    manager.syncHcMachines([{ ...lab, connected: false, why: "unreachable" }]);
    expect(manager.list()[1]).toMatchObject({ state: "disconnected", error: "herdr-core cannot reach this machine (unreachable)" });
    manager.syncHcMachines([lab]);
    await connected(manager, "lab");
    manager.syncHcMachines([{ ...lab, name: "lab2" }]);
    await connected(manager, "lab2");
    expect(manager.list()[1]).toMatchObject({ id: "hc-a32c7763ba582b75", name: "lab2", state: "connected" });
    manager.syncHcMachines([]);
    expect(manager.list()).toHaveLength(1);
    expect(events).toEqual(["start lab", "stop lab", "start lab", "stop lab", "start lab2", "stop lab2"]);
  });
});

describe("a core machine that is also an SSH or relay PC is shown once", () => {
  /** an SSH PC as the roster holds it, without the connection a real add makes */
  function addSsh(manager: MachineManager, id: string, name: string, destination: string) {
    const internal = manager as unknown as { machines: Map<string, unknown>; runtime(machine: unknown): unknown };
    internal.machines.set(id, internal.runtime({ id, name, kind: "ssh", target: { destination }, enabled: false, state: "disconnected", error: null, snapshot: null }));
  }
  const shown = (manager: MachineManager) => manager.list().slice(1).map((machine) => machine.id);

  it("keeps the SSH PC, starts no server for its twin, and shows the twin again once the SSH PC is gone", async () => {
    const { manager, events } = await fixture();
    addSsh(manager, "ssh-1", "Lab Omarchy", "ricardo@lab");
    manager.syncHcMachines([lab, { ...lab, id: "other", name: "other", target: "ricardo@elsewhere", host: "elsewhere" }]);
    await connected(manager, "other");
    expect(shown(manager)).toEqual(["ssh-1", "hc-other"]);
    expect(events).toEqual(["start other"]);
    manager.remove("ssh-1");
    await connected(manager, "lab");
    expect(shown(manager).sort()).toEqual(["hc-a32c7763ba582b75", "hc-other"]);
    expect(events).toContain("start lab");
  });

  it("drops a twin already shown when the SSH PC is added afterwards, at once", async () => {
    const { manager, events } = await fixture();
    manager.syncHcMachines([lab]);
    await connected(manager, "lab");
    expect(shown(manager)).toEqual(["hc-a32c7763ba582b75"]);
    addSsh(manager, "ssh-1", "omarchy", "ricardo@lab.tail1e211e.ts.net");
    (manager as unknown as { emit(): void }).emit();
    expect(shown(manager)).toEqual(["ssh-1"]);
    expect(events).toEqual(["start lab", "stop lab"]);
  });
});

describe("a machine's own server (#2497)", () => {
  it("shows, lists, diffs and makes no file of this disk as that machine's", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ovis-hc-machine-files-"));
    const file = join(dir, "only-on-this-pc.txt");
    writeFileSync(file, "this PC");
    const token = "t".repeat(64);
    const served = (localFiles: boolean) => createServer({ port: 0, hostname: "127.0.0.1", token, machines: false, bridgeOnly: true, localFiles, stateDir: join(dir, `state-${localFiles}`) });
    const machine = served(false);
    const own = served(true);
    cleanups.push(() => { machine.stop(); own.stop(); rmSync(dir, { recursive: true, force: true }); });
    const get = (server: ReturnType<typeof served>, path: string) => fetch(`http://127.0.0.1:${server.port}${path}`, { headers: { authorization: `Bearer ${token}` } });
    const ask = `/api/fs/file?path=${encodeURIComponent(file)}`;
    expect((await get(own, ask)).status).toBe(200);
    for (const path of [ask, `/api/fs/stat?path=${encodeURIComponent(file)}`, `/api/workspace/directories?path=${encodeURIComponent(dir)}`, "/api/workspace/diff/files?pane_id=t1", "/api/workspace/git/log?pane_id=t1", "/api/workspace/pr?pane_id=t1", "/api/workspace/pr/log?pane_id=t1", "/api/pane/files?pane_id=t1", "/api/pane/docs?pane_id=t1"]) {
      const answer = await get(machine, path);
      expect({ path, status: answer.status, code: ((await answer.json()) as { error?: { code?: string } }).error?.code }).toEqual({ path, status: 501, code: "unsupported" });
    }
  });
});

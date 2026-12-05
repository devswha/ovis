import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MachineManager } from "./machines.ts";
import type { CompletionTracker } from "./completion.ts";
import type { HcMachine } from "./herdr-core/machine-bridge.ts";
import type { PushService } from "./push.ts";

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); });

function connected(manager: MachineManager, name: string): Promise<void> {
  const ready = () => manager.list().some((pc) => pc.name === name && pc.state === "connected");
  if (ready()) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = manager.subscribe(() => { if (ready()) { stop(); resolve(); } });
    cleanups.push(stop);
  });
}

async function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "ovis-hc-machines-"));
  const manager = new MachineManager(dir, {} as PushService, {} as CompletionTracker, async () => { throw new Error("isolated local offline"); });
  const observe = spyOn(manager as unknown as { observe(runtime: { machine: { state: string } }): Promise<void> }, "observe").mockImplementation(async (runtime) => { runtime.machine.state = "connected"; });
  const events: string[] = [];
  cleanups.push(async () => { await manager.stop(); observe.mockRestore(); rmSync(dir, { recursive: true, force: true }); });
  const initial = Promise.resolve<HcMachine[]>([]);
  manager.watchHcMachines(() => initial, async (machine) => {
    events.push(`start ${machine.name}`);
    return { endpoint: { url: "http://127.0.0.1:1", token: "t" }, exited: new Promise(() => {}), stop: async () => { events.push(`stop ${machine.name}`); } };
  }, 3_600_000);
  await initial;
  return { manager, events };
}

const lab: HcMachine = { id: "a32c7763ba582b75", name: "lab", target: "user@lab.example.ts.net", host: "lab", connected: true, why: null };

describe("a core machine that is also an SSH PC is shown once", () => {
  /** an SSH PC as the roster holds it, without the connection a real add makes */
  function addSsh(manager: MachineManager, id: string, name: string, destination: string) {
    const internal = manager as unknown as { machines: Map<string, unknown>; runtime(machine: unknown): unknown };
    internal.machines.set(id, internal.runtime({ id, name, kind: "ssh", target: { destination }, enabled: false, state: "disconnected", error: null, snapshot: null }));
  }
  const shown = (manager: MachineManager) => manager.list().slice(1).map((machine) => machine.id);

  it("keeps the SSH PC, starts no server for its twin, and shows the twin again once the SSH PC is gone", async () => {
    const { manager, events } = await fixture();
    addSsh(manager, "ssh-1", "Lab Omarchy", "user@lab");
    manager.syncHcMachines([lab, { ...lab, id: "other", name: "other", target: "user@elsewhere", host: "elsewhere" }]);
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
    addSsh(manager, "ssh-1", "omarchy", "user@lab.example.ts.net");
    (manager as unknown as { emit(): void }).emit();
    expect(shown(manager)).toEqual(["ssh-1"]);
    expect(events).toEqual(["start lab", "stop lab"]);
  });
});

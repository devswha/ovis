import { afterEach, expect, it, spyOn } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Machine } from "../shared/machines.ts";
import type { CompletionTracker } from "./completion.ts";
import { MachineManager } from "./machines.ts";
import type { PushService } from "./push.ts";

type Runtime = { machine: Machine; attempts: number; retry?: ReturnType<typeof setTimeout> };
type Internals = { runtime(machine: Machine): Runtime; machines: Map<string, Runtime>; retryLater(runtime: Runtime): void; reconnect(runtime: Runtime): Promise<void> };

const cleanups: (() => void)[] = [];
afterEach(() => { for (const cleanup of cleanups.splice(0).reverse()) cleanup(); });

it("tells when it will try a PC again on its own only while that try waits, by the wall clock", () => {
  const dir = mkdtempSync(join(tmpdir(), "ovis-retry-at-"));
  const manager = new MachineManager(dir, {} as PushService, {} as CompletionTracker, async () => { throw new Error("fixture local offline"); });
  const internals = manager as unknown as Internals;
  const reconnect = spyOn(internals, "reconnect").mockImplementation(async () => {});
  cleanups.push(() => { reconnect.mockRestore(); manager.stop(); rmSync(dir, { recursive: true, force: true }); });
  const runtime = internals.runtime({ id: "pc", kind: "ssh", name: "PC", target: { destination: "pc" }, enabled: true, state: "reconnecting", snapshot: null, error: "ssh: connect to host pc port 22: Connection refused" });
  internals.machines.set("pc", runtime);
  const listed = () => manager.list().find((machine) => machine.id === "pc")!;
  expect(listed().retry_at).toBeUndefined();

  const now = spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-05T12:00:00Z"));
  cleanups.push(() => now.mockRestore());
  runtime.attempts = 3;
  internals.retryLater(runtime);
  // the fourth try waits 8 s
  expect(listed().retry_at).toBe("2026-12-05T12:00:08.000Z");

  manager.retryNow("pc");
  expect(reconnect).toHaveBeenCalledTimes(1);
  expect(listed().retry_at).toBeUndefined();
});

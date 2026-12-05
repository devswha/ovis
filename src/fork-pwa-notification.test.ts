import { expect, it } from "bun:test";
import { readFileSync } from "node:fs";

it("shows the friend of the alert's workspace, and the app's icon without a well-formed one", async () => {
  const listeners = new Map<string, (event: unknown) => void>();
  const icons: string[] = [];
  const worker = {
    addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
    clients: { matchAll: async () => [] },
    registration: { showNotification: async (_title: string, options: { icon: string }) => { icons.push(options.icon); } },
  };
  new Function("self", readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"))(worker);
  for (const friend of ["kuma", undefined, "../x"]) {
    let completion!: Promise<void>;
    const payload = { pane_id: "w1:p1", friend, title: "t", body: "b", tag: "a" };
    listeners.get("push")!({ data: { json: () => payload }, waitUntil: (promise: Promise<void>) => { completion = promise; } });
    await completion;
  }
  expect(icons).toEqual(["/friends/kuma.png", "/icons/icon-192.png?v=mono1", "/icons/icon-192.png?v=mono1"]);
});

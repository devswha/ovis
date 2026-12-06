import { expect, it } from "bun:test";

import type { Machine } from "../../shared/machines.ts";
import { openPage } from "../lib/page.fixture.ts";
import { useForkWindowTitle } from "./useForkApp.tsx";

const all = [{ id: "m1", name: "m1", state: "connected", snapshot: { panes: [{ pane_id: "shown", agent: "claude", workspace_id: "w1" }] } }] as unknown as Machine[];

it("adds the waiting count without breaking desktop window title lookups", async () => {
  const page = openPage();
  const machine: Machine = { ...all[0]!, kind: "local" };
  function App({ screen, waiting }: { screen: string | null; waiting: number }) {
    useForkWindowTitle("Pi", waiting, screen, machine, "m1", "shown");
    return null;
  }
  try {
    await page.render(<App screen={null} waiting={2} />);
    expect(document.title).toBe("(2) Pi · m1 · Ovis [m1 shown]");
    await page.render(<App screen="Desktop" waiting={2} />);
    expect(document.title).toBe("Screen · (2) Desktop · Ovis [m1 shown]");
    await page.render(<App screen="Desktop" waiting={0} />);
    expect(document.title).toBe("Screen · Desktop · Ovis [m1 shown]");
  } finally {
    await page.close();
  }
});

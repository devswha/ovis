import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import type { Machine } from "../../shared/machines.ts";
import { openPage, type Page } from "../lib/page.fixture.ts";
import { SettingsProvider } from "../lib/settings.ts";
import { useForkApp } from "./useForkApp.tsx";

const pane = (pane_id: string) => ({ pane_id, agent: "claude", workspace_id: "w1" });
const all = [{ id: "m1", name: "m1", state: "connected", snapshot: { panes: [pane("shown"), pane("hidden")] } }] as unknown as Machine[];
const shown = [{ ...all[0]!, snapshot: { panes: [pane("shown")] } }] as unknown as Machine[];

describe("useForkApp friends", () => {
  const realFetch = globalThis.fetch;
  let page: Page;
  beforeEach(() => { page = openPage(); });
  afterEach(async () => {
    await page.close();
    globalThis.fetch = realFetch;
  });

  it("keeps a hidden agent's friend: the request lists every agent, not just the shown ones", async () => {
    window.localStorage.setItem("ovis:settings", JSON.stringify({ agentFriends: true }));
    const requests: { live: string[] }[] = [];
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      requests.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ friends: {} }));
    }) as typeof fetch;
    function App() {
      useForkApp({ machines: shown, allMachines: all, selectedMachine: undefined, selectedMachineId: "m1", selectedPaneId: null, snapshot: null, inboxShown: false, openWebPage: () => false });
      return null;
    }
    await page.render(<SettingsProvider><App /></SettingsProvider>);
    expect(requests.at(-1)?.live).toEqual(["m1:hidden", "m1:shown"]);
  });
});

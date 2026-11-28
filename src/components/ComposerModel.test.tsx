import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { act } from "react";

import type { PaneModelState } from "../../shared/pane-model.ts";
import type { ConversationTurn } from "../../shared/protocol.ts";
import { openPage, type Page } from "../lib/page.fixture.ts";
import { SettingsProvider } from "../lib/settings.ts";
import { ModelSwitch, usePaneModel } from "./ComposerModel.tsx";

const PANE = "w9:p1";
const SAID = "make the retries idempotent";
const TURNS: ConversationTurn[] = [{ role: "user", ts: null, parts: [{ kind: "text", text: SAID }] }];
const AGENTS = [{ kind: "claude", label: "Claude Code" }, { kind: "codex", label: "Codex" }, { kind: "pi", label: "Pi" }];

describe("the composer's model switch", () => {
  let page: Page;
  let agent: PaneModelState;
  let switched: Array<[agent: string, firstMessage: string | null]>;

  function Pill() {
    const control = usePaneModel(PANE, "claude", null, true, "idle");
    if (control.state === null) return null;
    return <ModelSwitch paneId={PANE} agent="claude" control={control} onSwitchAgent={(kind, firstMessage) => { switched.push([kind, firstMessage]); }}>{`${control.shown.model} ${control.shown.effort}`}</ModelSwitch>;
  }

  beforeEach(() => {
    page = openPage();
    page.window.innerWidth = 1280;
    page.window.innerHeight = 900;
    // happy-dom lays nothing out: the menu's frame-by-frame follow of its pill would find the pill off the screen and close
    window.requestAnimationFrame = () => 0;
    window.cancelAnimationFrame = () => {};
    agent = {
      via: "acp",
      models: [{ id: "opus", label: "Opus 5.5" }, { id: "sonnet", label: "Sonnet 5" }],
      efforts: [{ id: "low", label: "low" }, { id: "high", label: "high" }],
      current: { model: "opus", effort: "high" },
    };
    switched = [];
    spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (input: string | URL | Request, init?: RequestInit) => {
      const { pathname } = new URL(input instanceof Request ? input.url : String(input), "http://localhost/");
      if (pathname === "/api/agents") return Response.json({ agents: AGENTS });
      if (pathname === "/api/pane/conversation") return Response.json({ source: "acp", turns: TURNS });
      if (pathname !== "/api/pane/model") return new Response(null, { status: 404 });
      if (init?.method !== "POST") return Response.json(agent);
      const { pane_id: _, ...change } = JSON.parse(String(init.body)) as { pane_id: string; model?: string; effort?: string };
      agent = { ...agent, current: { ...agent.current, ...change } };
      return Response.json({ ...agent, applied: true });
    }, { preconnect: globalThis.fetch.preconnect }));
  });

  afterEach(async () => {
    await page.close();
    mock.restore();
  });

  async function until(done: () => boolean): Promise<void> {
    for (let turn = 0; turn < 200 && !done(); turn += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    if (!done()) throw new Error("what the test waits for never came");
  }
  const press = (node: HTMLElement | null | undefined) => {
    if (!node) throw new Error("nothing to press");
    return act(async () => { node.click(); });
  };
  // what is compared is always text or a count: a failed comparison of happy-dom's nodes prints the whole document
  const menu = () => document.querySelector<HTMLElement>(".composer-model-menu");
  const edges = () => ({ top: menu()?.style.top, bottom: menu()?.style.bottom });
  const parts = () => [...(menu()?.querySelectorAll<HTMLElement>(".composer-model-part") ?? [])];
  const agentsRow = () => document.querySelector<HTMLElement>(".composer-model-menu > button:not([aria-disabled])");
  const summary = () => menu()?.querySelector<HTMLElement>('[role="checkbox"]');
  const rows = () => [...(menu()?.querySelectorAll<HTMLElement>('[role="menu"] button') ?? [])];
  const row = (label: string) => rows().find((item) => item.textContent === label);
  const pill = () => page.one(".composer-model-switch");

  async function open(at?: DOMRect): Promise<void> {
    await page.render(<SettingsProvider><Pill /></SettingsProvider>);
    await until(() => page.container.querySelector(".composer-model-switch") !== null);
    if (at) pill().getBoundingClientRect = () => at;
    await press(pill());
    await until(() => agentsRow() !== null);
  }

  it("names the model and the effort the agent runs in one row, and lists no choice and no agent until asked", async () => {
    await open();
    expect(parts().map((part) => part.querySelector(".composer-model-part-value")?.textContent)).toEqual(["Opus 5.5", "high"]);
    expect(rows().map((item) => item.textContent)).toEqual([]);
    expect(menu()?.querySelectorAll('[role="checkbox"]').length).toBe(0);
  });

  it("lists the choices of one part at a time, the one in force checked", async () => {
    await open();
    await press(parts()[0]);
    expect(rows().map((item) => [item.textContent, item.getAttribute("aria-checked")])).toEqual([["Opus 5.5", "true"], ["Sonnet 5", "false"]]);
    await press(parts()[1]);
    expect(rows().map((item) => [item.textContent, item.getAttribute("aria-checked")])).toEqual([["low", "false"], ["high", "true"]]);
  });

  it("offers the model alone when the agent reports no efforts", async () => {
    agent = { ...agent, efforts: [], current: { model: "opus", effort: null } };
    await open();
    expect(parts().map((part) => part.querySelector(".composer-model-part-value")?.textContent)).toEqual(["Opus 5.5"]);
  });

  it.each([
    ["model", 0, "Sonnet 5", "sonnet high"],
    ["effort", 1, "low", "opus low"],
  ] as const)("shows what the agent runs after a change of %s, and closes", async (_what, part, choice, runs) => {
    await open();
    await press(parts()[part]);
    await press(row(choice));
    await until(() => pill().textContent === runs);
    expect(document.querySelectorAll(".composer-model-menu").length).toBe(0);
  });

  it.each([
    ["with this conversation while the summary box is checked", true, expect.stringContaining(SAID)],
    ["with no first message once the box is cleared", false, null],
  ] as const)("opens a new tab for the agent picked, %s", async (_name, passes, firstMessage) => {
    await open();
    await press(agentsRow());
    expect(summary()?.getAttribute("aria-checked")).toBe("true");
    expect(rows().map((item) => item.textContent)).toEqual(["Codex", "Pi"]);
    if (!passes) await press(summary());
    await press(row("Codex"));
    await until(() => switched.length > 0);
    expect(switched).toEqual([["codex", firstMessage]]);
  });

  it.each([
    ["above a pill low on the screen", 800, { bottom: "104px", top: "" }],
    ["below a pill high on it", 40, { top: "78px", bottom: "" }],
  ] as const)("hangs from the pill's edge, %s, so a list that opens moves no row", async (_name, y, edge) => {
    await open(new page.window.DOMRect(1000, y, 100, 34));
    expect(edges()).toEqual(edge);
    await press(parts()[0]);
    expect(edges()).toEqual(edge);
  });
});

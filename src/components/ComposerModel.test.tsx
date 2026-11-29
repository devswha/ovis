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
const NINE = ["Opus 5.5", "Sonnet 5", "Haiku 5", "Opus 5", "Sonnet 4.8", "Opus 4.7", "Haiku 4.6", "Sonnet 4.6", "Opus 4.5"].map((label) => ({ id: label.toLowerCase().replaceAll(" ", "-"), label }));

describe("the composer's model switch", () => {
  let page: Page;
  let agent: PaneModelState;
  let switches: boolean;
  let switched: Array<[agent: string, firstMessage: string | null]>;

  function Pill() {
    const control = usePaneModel(PANE, "claude", null, true, "idle");
    if (control.state === null) return null;
    return <ModelSwitch paneId={PANE} agent="claude" control={control} onSwitchAgent={switches ? (kind, firstMessage) => { switched.push([kind, firstMessage]); } : undefined}>{`${control.shown.model} ${control.shown.effort}`}</ModelSwitch>;
  }

  beforeEach(() => {
    page = openPage();
    page.window.innerWidth = 1280;
    page.window.innerHeight = 900;
    // happy-dom lays nothing out: the panel's frame-by-frame follow of its pill would find the pill off the screen and close
    window.requestAnimationFrame = () => 0;
    window.cancelAnimationFrame = () => {};
    agent = {
      via: "acp",
      models: [{ id: "opus", label: "Opus 5.5" }, { id: "sonnet", label: "Sonnet 5" }],
      efforts: [{ id: "low", label: "low" }, { id: "high", label: "high" }],
      current: { model: "opus", effort: "high" },
    };
    switches = true;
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
  const all = (selector: string) => [...(menu()?.querySelectorAll<HTMLElement>(selector) ?? [])];
  const edges = () => ({ top: menu()?.style.top, bottom: menu()?.style.bottom });
  const tabs = () => all('[role="tab"]');
  const models = () => all('.composer-model-models [role="menuitemradio"]');
  const efforts = () => all('.composer-model-efforts [role="menuitemradio"]');
  const names = (rows: HTMLElement[]) => rows.map((row) => row.textContent);
  const checks = (rows: HTMLElement[]) => rows.map((row) => [row.textContent, row.getAttribute("aria-checked")]);
  const field = () => all("input")[0] as HTMLInputElement;
  const more = () => all(".composer-model-more")[0];
  const summary = () => all('[role="checkbox"]')[0];
  const opensTab = () => all(".composer-model-other > button:not([role])")[0];
  const covered = () => all(".composer-model-own[inert]").length === 1;
  const pill = () => page.one(".composer-model-switch");

  async function open(at?: DOMRect): Promise<void> {
    await page.render(<SettingsProvider><Pill /></SettingsProvider>);
    await until(() => page.container.querySelector(".composer-model-switch") !== null);
    if (at) pill().getBoundingClientRect = () => at;
    await press(pill());
    await until(() => menu() !== null && (!switches || tabs().length === AGENTS.length));
  }

  it("lists the models and the reasoning levels at once, each with a check on what the agent runs", async () => {
    await open();
    expect(checks(models())).toEqual([["Opus 5.5", "true"], ["Sonnet 5", "false"]]);
    expect(checks(efforts())).toEqual([["low", "false"], ["high", "true"]]);
  });

  it("draws no reasoning column for an agent that reports no efforts", async () => {
    agent = { ...agent, efforts: [], current: { model: "opus", effort: null } };
    await open();
    expect(names(models())).toEqual(["Opus 5.5", "Sonnet 5"]);
    expect(all(".composer-model-efforts").length).toBe(0);
  });

  it("filters the models by the words typed, in a name or an id, and says when none is left", async () => {
    agent = { ...agent, models: NINE };
    await open();
    await page.type(field(), "son 4");
    expect(names(models())).toEqual(["Sonnet 4.8", "Sonnet 4.6"]);
    await page.type(field(), "opus-4");
    expect(names(models())).toEqual(["Opus 4.7", "Opus 4.5"]);
    await page.type(field(), "zzz");
    expect([models().length, all('.composer-model-models [role="status"]').length]).toEqual([0, 1]);
  });

  it.each([
    ["seven models whole, where Show more would hide a single row", 7, "opus-5.5", 7, 0],
    ["the first six of a longer list over Show more", 9, "opus-5.5", 6, 1],
    ["a longer list whole when the model in force lies past the sixth row", 9, "sonnet-4.6", 9, 0],
  ] as const)("lists %s", async (_name, count, current, shown, folded) => {
    agent = { ...agent, models: NINE.slice(0, count), current: { model: current, effort: "high" } };
    await open();
    expect([models().length, all(".composer-model-more").length]).toEqual([shown, folded]);
  });

  it("lists the rest on Show more, and hands its focus to the model that takes its place", async () => {
    agent = { ...agent, models: NINE };
    await open();
    more()?.focus();
    await press(more());
    expect(names(models())).toEqual(NINE.map((model) => model.label));
    expect([all(".composer-model-more").length, document.activeElement?.textContent]).toEqual([0, "Haiku 4.6"]);
  });

  it.each([
    ["model", () => models()[1], "sonnet high"],
    ["effort", () => efforts()[0], "opus low"],
  ] as const)("shows what the agent runs after a change of %s, and closes", async (_what, row, runs) => {
    await open();
    await press(row());
    await until(() => pill().textContent === runs);
    expect(document.querySelectorAll(".composer-model-menu").length).toBe(0);
  });

  it("takes the first match on Enter in the field", async () => {
    await open();
    await page.type(field(), "son");
    await act(async () => { field().dispatchEvent(new page.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }) as unknown as Event); });
    await until(() => pill().textContent === "sonnet high");
  });

  it("moves within a part with the arrows and between the parts with Tab, and picks the rail's mark an arrow reaches", async () => {
    await open();
    const key = (name: string, shiftKey = false) => act(async () => {
      document.activeElement?.dispatchEvent(new page.window.KeyboardEvent("keydown", { key: name, shiftKey, bubbles: true, cancelable: true }) as unknown as Event);
    });
    const at = () => document.activeElement?.tagName === "INPUT" ? "field" : document.activeElement?.textContent || document.activeElement?.getAttribute("aria-label");
    field().focus();
    const reached: Array<string | null | undefined> = [];
    for (const [name, shiftKey] of [["ArrowDown"], ["ArrowDown"], ["Tab"], ["Tab", true], ["ArrowDown"], ["ArrowUp"], ["Tab", true], ["ArrowDown"]] as const) {
      await key(name, shiftKey);
      reached.push(at());
    }
    expect(reached).toEqual(["Opus 5.5", "Sonnet 5", "high", "field", "Opus 5.5", "field", "Claude Code", "Codex"]);
    expect(covered()).toBe(true);
  });

  it("puts the pane's own agent first in the rail, selected, and the PC's other agents after it", async () => {
    await open();
    expect(tabs().map((tab) => [tab.getAttribute("aria-label"), tab.getAttribute("aria-selected")])).toEqual([["Claude Code", "true"], ["Codex", "false"], ["Pi", "false"]]);
    expect([covered(), all('[role="checkbox"]').length]).toEqual([false, 0]);
  });

  it("draws no rail where no new tab opens", async () => {
    switches = false;
    await open();
    expect([tabs().length, models().length]).toEqual([0, 2]);
  });

  it("covers the lists with the picked agent's rows, and shows them again on the pane's own tab", async () => {
    await open();
    await press(tabs()[1]);
    expect(tabs().map((tab) => tab.getAttribute("aria-selected"))).toEqual(["false", "true", "false"]);
    expect([covered(), summary()?.getAttribute("aria-checked")]).toEqual([true, "true"]);
    await press(tabs()[0]);
    expect([covered(), all('[role="checkbox"]').length]).toEqual([false, 0]);
  });

  it.each([
    ["with this conversation while the summary box is checked", true, expect.stringContaining(SAID)],
    ["with no first message once the box is cleared", false, null],
  ] as const)("opens a new tab for the agent picked in the rail, %s", async (_name, passes, firstMessage) => {
    await open();
    await press(tabs()[1]);
    if (!passes) await press(summary());
    await press(opensTab());
    await until(() => switched.length > 0);
    expect(switched).toEqual([["codex", firstMessage]]);
    expect(document.querySelectorAll(".composer-model-menu").length).toBe(0);
  });

  it.each([
    ["above a pill low on the screen", 800, { bottom: "104px", top: "" }],
    ["below a pill high on it", 40, { top: "78px", bottom: "" }],
  ] as const)("hangs from the pill's edge, %s, so a pick in the rail moves nothing", async (_name, y, edge) => {
    await open(new page.window.DOMRect(1000, y, 100, 34));
    expect(edges()).toEqual(edge);
    await press(tabs()[1]);
    expect(edges()).toEqual(edge);
  });
});

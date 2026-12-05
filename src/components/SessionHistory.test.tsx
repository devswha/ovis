import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { act } from "react";
import { openPage, type Page } from "../lib/page.fixture.ts";

import type { HerdrPane, WorkspaceInfo } from "../../shared/protocol.ts";
import { MachineContext } from "../lib/machineContext.tsx";
import { SettingsProvider } from "../lib/settings.ts";
import { SessionHistory } from "./SessionHistory.tsx";

describe("SessionHistory", () => {
  let page: Page;
  const HTMLElementBefore = Object.getOwnPropertyDescriptor(globalThis, "HTMLElement");

  beforeEach(() => {
    page = openPage("http://ovis.test/");
    Object.defineProperty(globalThis, "HTMLElement", { configurable: true, value: page.window.HTMLElement });
    spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (input: string | URL | Request) => String(input).includes("/agents") ? Response.json({ agents: [{ kind: "pi", label: "Pi" }, { kind: "codex", label: "Codex" }] }) : Response.json({ workspace_id: "w1", agent: "pi", cwd: "/repo", sessions: [] }), { preconnect: globalThis.fetch.preconnect }));
  });

  afterEach(async () => {
    await page.close();
    mock.restore();
    if (HTMLElementBefore) Object.defineProperty(globalThis, "HTMLElement", HTMLElementBefore);
    else Reflect.deleteProperty(globalThis, "HTMLElement");
  });

  it("renders the next action when the selected agent has no saved sessions", async () => {
    const workspace: WorkspaceInfo = { workspace_id: "w1", label: "release", active_tab_id: "w1:t1", number: 1, pane_count: 1, tab_count: 1, agent_status: "idle", focused: false };
    await page.render(<SettingsProvider><MachineContext.Provider value="local"><SessionHistory workspace={workspace} panes={[] as HerdrPane[]} agent="pi" onClose={() => undefined} onSelectPane={() => undefined} onResumed={() => undefined} /></MachineContext.Provider></SettingsProvider>);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(page.window.document.body.textContent).toContain("No earlier Pi sessions in this folder. Choose another agent.");
  });

  it("shows Continue in… on rows when continues is available and hides source, uninstalled, and unsupported agents", async () => {
    const fetched: { url: string; body?: string }[] = [];
    spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      fetched.push({ url, ...(typeof init?.body === "string" ? { body: init.body } : {}) });
      if (url.includes("/agents")) {
        return Response.json({
          continues: true,
          agents: [
            { kind: "claude", label: "Claude Code", installed: true },
            { kind: "codex", label: "Codex", installed: true },
            { kind: "agy", label: "Antigravity", installed: true },
            { kind: "gemini", label: "Gemini CLI", installed: false },
            { kind: "omp", label: "Oh My Pi", installed: true },
          ],
        });
      }
      if (url.includes("/sessions/continue")) {
        return Response.json({ action: "created", workspace_id: "w1", pane_id: "p-cont", agent_started: true });
      }
      return Response.json({
        workspace_id: "w1",
        agent: "codex",
        cwd: "/repo",
        sessions: [{
          id: "thread-1",
          title: "Fix auth",
          firstMessage: "Fix auth bug",
          startedAt: "2026-12-04T00:00:00Z",
          updatedAt: "2026-12-04T01:00:00Z",
          resume: { argv: ["resume", "thread-1"] },
        }],
      });
    }, { preconnect: globalThis.fetch.preconnect }));

    const continued: [string, string][] = [];
    const workspace: WorkspaceInfo = { workspace_id: "w1", label: "release", active_tab_id: "w1:t1", number: 1, pane_count: 1, tab_count: 1, agent_status: "idle", focused: false };
    await page.render(<SettingsProvider><MachineContext.Provider value="local"><SessionHistory workspace={workspace} panes={[] as HerdrPane[]} agent="codex" onClose={() => undefined} onSelectPane={() => undefined} onResumed={() => undefined} onContinued={(paneId, targetKind) => continued.push([paneId, targetKind])} /></MachineContext.Provider></SettingsProvider>);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    const continueBtn = page.window.document.body.querySelector('button[aria-label="Continue Fix auth in…"]') as unknown as HTMLButtonElement | null;
    expect(continueBtn).not.toBeNull();
    await act(async () => { continueBtn!.click(); await Promise.resolve(); await Promise.resolve(); });

    const dialogs = [...page.window.document.body.querySelectorAll('[role="dialog"]')];
    const continueDialog = dialogs.at(-1)!;
    const picker = continueDialog.querySelector('[role="combobox"]') as unknown as HTMLButtonElement;
    await act(async () => { picker.click(); });
    const optionTexts = [...continueDialog.querySelectorAll('[role="option"]')].map((el) => el.textContent);
    expect(optionTexts).toEqual(["Claude Code", "Antigravity"]);

    const claudeOption = continueDialog.querySelector('[role="option"]') as unknown as HTMLElement;
    await act(async () => { claudeOption.click(); });
    const submit = [...continueDialog.querySelectorAll('button[type="submit"]')].at(-1) as unknown as HTMLButtonElement;
    await act(async () => { submit.click(); await Promise.resolve(); await Promise.resolve(); });

    expect(continued).toEqual([["p-cont", "claude"]]);
    const call = fetched.find((entry) => entry.url.includes("/sessions/continue"));
    expect(JSON.parse(call!.body!)).toEqual({
      workspace_id: "w1",
      target: "claude",
      session: { agent: "codex", id: "thread-1", cwd: "/repo" },
    });
  });

  it("hides Continue in… when continues is absent", async () => {
    const workspace: WorkspaceInfo = { workspace_id: "w1", label: "release", active_tab_id: "w1:t1", number: 1, pane_count: 1, tab_count: 1, agent_status: "idle", focused: false };
    await page.render(<SettingsProvider><MachineContext.Provider value="local"><SessionHistory workspace={workspace} panes={[] as HerdrPane[]} agent="codex" onClose={() => undefined} onSelectPane={() => undefined} onResumed={() => undefined} /></MachineContext.Provider></SettingsProvider>);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(page.window.document.body.textContent).not.toContain("Continue in…");
  });
});

import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { act } from "react";
import { openPage, type Page } from "../lib/page.fixture.ts";

import { MachineContext } from "../lib/machineContext.tsx";
import { SettingsProvider } from "../lib/settings.ts";
import { ContinueInDialog } from "./ContinueInDialog.tsx";

describe("ContinueInDialog", () => {
  let page: Page;
  const HTMLElementBefore = Object.getOwnPropertyDescriptor(globalThis, "HTMLElement");

  beforeEach(() => {
    page = openPage("http://ovis.test/");
    Object.defineProperty(globalThis, "HTMLElement", { configurable: true, value: page.window.HTMLElement });
  });

  afterEach(async () => {
    await page.close();
    mock.restore();
    if (HTMLElementBefore) Object.defineProperty(globalThis, "HTMLElement", HTMLElementBefore);
    else Reflect.deleteProperty(globalThis, "HTMLElement");
  });

  it("loads agents, hides the source agent and unsupported targets, and surfaces server errors", async () => {
    let failLaunch = true;
    spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("/agents")) {
        return Response.json({
          continues: true,
          agents: [
            { kind: "claude", label: "Claude Code", installed: true },
            { kind: "codex", label: "Codex", installed: true },
            { kind: "omp", label: "Oh My Pi", installed: true },
          ],
        });
      }
      if (failLaunch) {
        return Response.json({ error: { code: "no_session_id", message: "this pane has no saved session id yet" } }, { status: 409 });
      }
      return Response.json({ action: "created", workspace_id: "w1", pane_id: "p-new", agent_started: true });
    }, { preconnect: globalThis.fetch.preconnect }));

    const continued: [string, string][] = [];
    await page.render(
      <SettingsProvider>
        <MachineContext.Provider value="local">
          <ContinueInDialog
            target={{ machineId: "local", workspaceId: "w1", paneId: "p1", session: { agent: "claude", title: "Review PR" } }}
            onClose={() => undefined}
            onContinued={(paneId, targetKind) => continued.push([paneId, targetKind])}
          />
        </MachineContext.Provider>
      </SettingsProvider>,
    );
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    const combobox = page.window.document.body.querySelector('[role="combobox"]') as unknown as HTMLButtonElement;
    expect(combobox.textContent).toContain("Codex");

    const submit = page.window.document.body.querySelector('button[type="submit"]') as unknown as HTMLButtonElement;
    await act(async () => { submit.click(); await Promise.resolve(); await Promise.resolve(); });
    expect(page.window.document.body.textContent).toContain("This pane has no saved session to continue.");

    failLaunch = false;
    await act(async () => { submit.click(); await Promise.resolve(); await Promise.resolve(); });
    expect(continued).toEqual([["p-new", "codex"]]);
  });

  it("offers Open when the target is still starting past the start timeout", async () => {
    spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("/agents")) {
        return Response.json({ continues: true, agents: [{ kind: "claude", label: "Claude Code", installed: true }, { kind: "codex", label: "Codex", installed: true }] });
      }
      return Response.json({
        action: "created",
        workspace_id: "w1",
        pane_id: "p-still",
        agent_started: false,
        error: { code: "agent_still_starting", message: "codex is still starting in the new tab." },
      });
    }, { preconnect: globalThis.fetch.preconnect }));

    const opened: [string, string][] = [];
    await page.render(
      <SettingsProvider>
        <MachineContext.Provider value="local">
          <ContinueInDialog
            target={{ machineId: "local", workspaceId: "w1", paneId: "p1", session: { agent: "claude", title: "Review PR" } }}
            onClose={() => undefined}
            onContinued={(paneId, targetKind) => opened.push([paneId, targetKind])}
          />
        </MachineContext.Provider>
      </SettingsProvider>,
    );
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    const submit = page.window.document.body.querySelector('button[type="submit"]') as unknown as HTMLButtonElement;
    await act(async () => { submit.click(); await Promise.resolve(); await Promise.resolve(); });

    expect(page.window.document.body.textContent).toContain("continues is still starting Codex in the new tab.");
    const buttons = [...page.window.document.body.querySelectorAll("button")];
    const openBtn = buttons.find((btn) => btn.textContent === "Open") as unknown as HTMLButtonElement;
    expect(openBtn).toBeDefined();
    await act(async () => { openBtn.click(); });
    expect(opened).toEqual([["p-still", "codex"]]);
  });
});

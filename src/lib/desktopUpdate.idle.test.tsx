import { afterEach, beforeEach, expect, it, jest } from "bun:test";
import { act, createElement } from "react";
import { openPage, type Page } from "./page.fixture.ts";
import {
  cancelDesktopInstallWhenIdle,
  IDLE_INSTALL_SETTLE_MS,
  reportAgentsBusy,
  resetDesktopIdleInstallForTests,
  scheduleDesktopInstallWhenIdle,
  useDesktopUpdate,
  type DesktopUpdateBridge,
  type DesktopUpdateLine,
} from "./desktopUpdate.ts";

let page: Page;

beforeEach(() => {
  page = openPage("https://ovis.test/");
  jest.useFakeTimers();
  resetDesktopIdleInstallForTests();
});

afterEach(async () => {
  jest.useRealTimers();
  resetDesktopIdleInstallForTests();
  await page.close();
});

function installBridge() {
  let installs = 0;
  let listener: ((value: unknown) => void) | undefined;
  const bridge: DesktopUpdateBridge = {
    current: async () => ({ version: "0.6.0", closed: false }),
    onChange: (fn) => { listener = fn; return () => { listener = undefined; }; },
    install: async () => { installs += 1; },
    close: () => { listener?.({ version: "0.6.0", closed: true }); },
  };
  (page.window as unknown as { ovisUpdate?: DesktopUpdateBridge }).ovisUpdate = bridge;
  return { get installs() { return installs; } };
}

it("waits while agents are busy and triggers install once work finishes and settles", async () => {
  const bridge = installBridge();
  reportAgentsBusy(true);
  const state: { line: DesktopUpdateLine | null } = { line: null };
  function Harness() {
    state.line = useDesktopUpdate(IDLE_INSTALL_SETTLE_MS);
    return null;
  }

  await page.render(createElement(Harness));
  await act(async () => { await Promise.resolve(); });
  expect(state.line?.version).toBe("0.6.0");
  expect(state.line?.agentsBusy).toBe(true);
  expect(state.line?.installWhenIdle).toBe(false);

  await act(async () => { state.line?.scheduleInstallWhenIdle?.(); });
  expect(state.line?.installWhenIdle).toBe(true);
  await act(async () => { jest.advanceTimersByTime(IDLE_INSTALL_SETTLE_MS * 3); });
  expect(bridge.installs).toBe(0);

  // Brief idle blip followed by work resuming does NOT restart mid-handoff
  await act(async () => { reportAgentsBusy(false); });
  await act(async () => { jest.advanceTimersByTime(IDLE_INSTALL_SETTLE_MS - 100); });
  await act(async () => { reportAgentsBusy(true); });
  await act(async () => { jest.advanceTimersByTime(IDLE_INSTALL_SETTLE_MS * 2); });
  expect(bridge.installs).toBe(0);

  // Truly idle -> settles and installs
  await act(async () => { reportAgentsBusy(false); });
  await act(async () => { jest.advanceTimersByTime(IDLE_INSTALL_SETTLE_MS); });
  expect(bridge.installs).toBe(1);
});

it("does not install when a scheduled idle update is cancelled before work ends", async () => {
  const bridge = installBridge();
  reportAgentsBusy(true);
  function Harness() {
    useDesktopUpdate(IDLE_INSTALL_SETTLE_MS);
    return null;
  }

  await page.render(createElement(Harness));
  await act(async () => { await Promise.resolve(); });
  await act(async () => { scheduleDesktopInstallWhenIdle("0.6.0"); });
  await act(async () => { cancelDesktopInstallWhenIdle(); });
  await act(async () => { reportAgentsBusy(false); });
  await act(async () => { jest.advanceTimersByTime(IDLE_INSTALL_SETTLE_MS * 2); });
  expect(bridge.installs).toBe(0);
});

import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test";
import { createElement } from "react";
import type { ConversationPart } from "../../shared/protocol.ts";
import { PendingWorkHead, turnWork, WorkBlockView } from "../components/ChatWork.tsx";
import { openPage, type Page } from "./page.fixture.ts";
import { SettingsProvider } from "./settings.ts";
import { liveClockSubscriberCount, subscribeLiveClock, useLiveElapsedRef } from "./liveClock.ts";

describe("liveClock", () => {
  let page: Page;
  let visibilityState: DocumentVisibilityState;
  let savedSetInterval: typeof setInterval;
  let savedClearInterval: typeof clearInterval;

  beforeEach(() => {
    page = openPage();
    visibilityState = "visible";
    savedSetInterval = globalThis.setInterval;
    savedClearInterval = globalThis.clearInterval;
    Object.defineProperty(page.window.document, "visibilityState", {
      configurable: true,
      get: () => visibilityState,
    });
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-06T00:00:00.000Z"));
  });

  afterEach(async () => {
    jest.useRealTimers();
    globalThis.setInterval = savedSetInterval;
    globalThis.clearInterval = savedClearInterval;
    await page.close();
  });

  it("shares a single 1s interval across subscribers and stops it when the last unsubscribes", () => {
    let intervalsStarted = 0;
    let intervalsCleared = 0;
    const realSet = globalThis.setInterval;
    const realClear = globalThis.clearInterval;
    globalThis.setInterval = ((...args: Parameters<typeof setInterval>) => {
      intervalsStarted += 1;
      return realSet(...args);
    }) as typeof setInterval;
    globalThis.clearInterval = ((id: Parameters<typeof clearInterval>[0]) => {
      intervalsCleared += 1;
      return realClear(id);
    }) as typeof clearInterval;

    const ticksA: number[] = [];
    const ticksB: number[] = [];
    const stopA = subscribeLiveClock((now) => ticksA.push(now));
    const stopB = subscribeLiveClock((now) => ticksB.push(now));

    expect(liveClockSubscriberCount()).toBe(2);
    expect(intervalsStarted).toBe(1);
    expect(intervalsCleared).toBe(0);

    jest.advanceTimersByTime(1000);
    expect(ticksA).toHaveLength(1);
    expect(ticksB).toHaveLength(1);
    expect(ticksA[0]).toBe(ticksB[0]);

    stopA();
    stopA(); // idempotent
    expect(liveClockSubscriberCount()).toBe(1);
    expect(intervalsCleared).toBe(0);

    jest.advanceTimersByTime(1000);
    expect(ticksA).toHaveLength(1);
    expect(ticksB).toHaveLength(2);

    stopB();
    expect(liveClockSubscriberCount()).toBe(0);
    expect(intervalsCleared).toBe(1);

    jest.advanceTimersByTime(3000);
    expect(ticksB).toHaveLength(2);
  });

  it("skips ticks while hidden and ticks immediately on visibilitychange back to visible", () => {
    const ticks: number[] = [];
    const stop = subscribeLiveClock((now) => ticks.push(now));

    visibilityState = "hidden";
    jest.advanceTimersByTime(3000);
    expect(ticks).toHaveLength(0);

    visibilityState = "visible";
    page.window.document.dispatchEvent(new page.window.Event("visibilitychange"));
    expect(ticks).toHaveLength(1);
    expect(ticks[0]).toBe(Date.parse("2026-12-06T00:00:03.000Z"));

    stop();
  });

  it("updates DOM textContent directly via useLiveElapsedRef with zero React re-renders per second", async () => {
    let renders = 0;
    const format = (ms: number): string | null => (ms < 1000 ? null : `· ${Math.floor(ms / 1000)}s`);

    function Probe({ startMs }: { startMs: number | null }) {
      renders += 1;
      const ref = useLiveElapsedRef<HTMLSpanElement>(startMs, format);
      return createElement("span", { className: "elapsed", ref });
    }

    const start = Date.now();
    await page.render(createElement(Probe, { startMs: start }));
    const node = page.one(".elapsed");
    expect(renders).toBe(1);
    expect(node.textContent).toBe("");
    expect(liveClockSubscriberCount()).toBe(1);

    jest.advanceTimersByTime(1000);
    expect(node.textContent).toBe("· 1s");
    expect(renders).toBe(1);

    jest.advanceTimersByTime(4000);
    expect(node.textContent).toBe("· 5s");
    expect(renders).toBe(1);

    // Turning startMs to null clears text and unsubscribes immediately.
    await page.render(createElement(Probe, { startMs: null }));
    expect(node.textContent).toBe("");
    expect(liveClockSubscriberCount()).toBe(0);

    // Non-finite startMs also stays idle and empty.
    await page.render(createElement(Probe, { startMs: Number.NaN }));
    expect(node.textContent).toBe("");
    expect(liveClockSubscriberCount()).toBe(0);
  });

  it("ticks PendingWorkHead after 1s while keeping immediate textContent as exact Working…", async () => {
    await page.render(createElement(SettingsProvider, null, createElement(PendingWorkHead, { title: "Working…" })));
    const head = page.one(".work-block.is-pending");
    expect(head.textContent).toBe("Working…");
    expect(page.one(".work-block-elapsed").textContent).toBe("");

    jest.advanceTimersByTime(1000);
    expect(page.one(".work-block-elapsed").textContent).toBe("· 1s");

    jest.advanceTimersByTime(2000);
    expect(page.one(".work-block-elapsed").textContent).toBe("· 3s");

    // Reserved pending heads do not subscribe to the clock or render elapsed text.
    await page.render(createElement(SettingsProvider, null, createElement(PendingWorkHead, { title: "Working…", reserved: true })));
    expect(page.container.querySelector(".work-block-elapsed")).toBeNull();
    expect(liveClockSubscriberCount()).toBe(0);
  });

  it("shows live active-step indicators when part.state is omitted and keeps is-waiting calm", async () => {
    const inFlight: ConversationPart[] = [
      { kind: "tool", name: "run_command", summary: "bun test", input: JSON.stringify({ CommandLine: "bun test" }), output: "" },
    ];
    await page.render(createElement(SettingsProvider, null, createElement(WorkBlockView, {
      paneId: "p1",
      parts: inFlight,
      work: turnWork(inFlight, "r1"),
      memoryKey: "w1",
      duration: null,
      startedAt: null,
      live: true,
      waiting: false,
      defaultOpen: false,
      showThinking: false,
      expandThinking: false,
      pendingHead: true,
    })));
    expect(page.container.querySelector(".work-block-active-icon.is-running .work-row-spinner")).not.toBeNull();
    expect(page.one(".work-block-title").textContent).toBe("Working…");

    const withOutput: ConversationPart[] = [
      { kind: "tool", name: "read_file", summary: "src/app.ts", input: JSON.stringify({ Path: "src/app.ts" }), output: "export const ok = true;" },
    ];
    await page.render(createElement(SettingsProvider, null, createElement(WorkBlockView, {
      paneId: "p1",
      parts: withOutput,
      work: turnWork(withOutput, "r2"),
      memoryKey: "w2",
      duration: null,
      startedAt: null,
      live: true,
      waiting: false,
      defaultOpen: false,
      showThinking: false,
      expandThinking: false,
      pendingHead: true,
    })));
    expect(page.container.querySelector(".work-block-active-icon.is-live-step")).not.toBeNull();
    expect(page.container.querySelector(".work-block-active-icon .work-row-spinner")).toBeNull();

    // Waiting (blocked on user) renders Needs you with no active-step spinner and no elapsed counter.
    await page.render(createElement(SettingsProvider, null, createElement(WorkBlockView, {
      paneId: "p1",
      parts: inFlight,
      work: turnWork(inFlight, "r3"),
      memoryKey: "w3",
      duration: null,
      startedAt: null,
      live: true,
      waiting: true,
      defaultOpen: false,
      showThinking: false,
      expandThinking: false,
      pendingHead: true,
    })));
    expect(page.one(".work-block.is-live.is-waiting .work-block-title").textContent).toBe("Needs you");
    expect(page.container.querySelector(".work-block-active-step")).toBeNull();
    expect(page.container.querySelector(".work-block-elapsed")).toBeNull();
    expect(liveClockSubscriberCount()).toBe(0);
  });
});

import { afterEach, beforeEach, describe, expect, it, jest, spyOn } from "bun:test";
import { act, createElement } from "react";

import { openPage, type Page } from "./page.fixture.ts";
import { PROGRESSIVE_STEP_MS, REVEAL_MAX_STEPS, useProgressiveText } from "./useProgressiveText.ts";

let page: Page;
let reducedMotion = false;
let renderCount = 0;

function Harness({ text, streaming, revealOnMount }: { text: string; streaming: boolean; revealOnMount?: boolean }) {
  renderCount += 1;
  const displayed = useProgressiveText(text, streaming, revealOnMount === undefined ? undefined : { revealOnMount });
  return createElement("div", { "data-testid": "out" }, displayed);
}

const shown = (): string => page.one('[data-testid="out"]').textContent ?? "";

beforeEach(() => {
  page = openPage();
  reducedMotion = false;
  renderCount = 0;
  Object.defineProperty(page.window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)" ? reducedMotion : false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }),
  });
  jest.useFakeTimers();
});

afterEach(async () => {
  jest.useRealTimers();
  await page.close();
});

describe("useProgressiveText", () => {
  it("never animates on initial mount even when streaming with a long block", async () => {
    const initial = "This is an already-present long streaming paragraph that must render immediately on mount with zero delay.";
    const setTimeoutSpy = spyOn(globalThis, "setTimeout");
    try {
      await page.render(createElement(Harness, { text: initial, streaming: true }));
      expect(shown()).toBe(initial);
      expect(setTimeoutSpy.mock.calls.filter((call) => call[1] === PROGRESSIVE_STEP_MS)).toHaveLength(0);
      const rendersAfterMount = renderCount;
      await act(async () => { jest.advanceTimersByTime(500); });
      expect(renderCount).toBe(rendersAfterMount);
      expect(shown()).toBe(initial);
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });

  it("never animates when streaming is false", async () => {
    const base = "Start.";
    const grown = `${base} ${"word ".repeat(40).trim()}`;
    const setTimeoutSpy = spyOn(globalThis, "setTimeout");
    try {
      await page.render(createElement(Harness, { text: base, streaming: false }));
      expect(shown()).toBe(base);
      await page.render(createElement(Harness, { text: grown, streaming: false }));
      expect(shown()).toBe(grown);
      expect(setTimeoutSpy.mock.calls.filter((call) => call[1] === PROGRESSIVE_STEP_MS)).toHaveLength(0);
      const rendersAfterUpdate = renderCount;
      await act(async () => { jest.advanceTimersByTime(500); });
      expect(renderCount).toBe(rendersAfterUpdate);
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });

  it("continues progressive chunk reveal even under prefers-reduced-motion: reduce (matching WebSocket streaming)", async () => {
    reducedMotion = true;
    const base = "Start.";
    const grown = `${base} ${"alpha beta gamma delta ".repeat(10).trim()}`;
    await page.render(createElement(Harness, { text: base, streaming: true }));
    await page.render(createElement(Harness, { text: grown, streaming: true }));
    expect(shown().length).toBeLessThan(grown.length);
    await act(async () => { jest.advanceTimersByTime(400); });
    expect(shown()).toBe(grown);
  });

  it("shows small prefix extensions (< 24 chars) immediately without scheduling timers", async () => {
    const setTimeoutSpy = spyOn(globalThis, "setTimeout");
    try {
      await page.render(createElement(Harness, { text: "Hello", streaming: true }));
      await page.render(createElement(Harness, { text: "Hello world, friend!", streaming: true }));
      expect(shown()).toBe("Hello world, friend!");
      expect(setTimeoutSpy.mock.calls.filter((call) => call[1] === PROGRESSIVE_STEP_MS)).toHaveLength(0);
      const rendersAfterUpdate = renderCount;
      await act(async () => { jest.advanceTimersByTime(500); });
      expect(renderCount).toBe(rendersAfterUpdate);
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });

  it("progressively reveals coarse live chunks on word boundaries and finishes within <= 320ms", async () => {
    const base = "Intro:";
    const chunk =
      " The streaming architecture splits settled markdown blocks and smoothly reveals newly appended paragraphs on clean word boundaries without breaking text selection.";
    const full = base + chunk;

    await page.render(createElement(Harness, { text: base, streaming: true }));
    expect(shown()).toBe(base);

    await page.render(createElement(Harness, { text: full, streaming: true }));
    // Immediately after arrival, has not dumped the entire coarse block at once.
    expect(shown()).toBe(base);

    const intermediate: string[] = [];
    let elapsed = 0;
    while (shown().length < full.length && elapsed < 320) {
      await act(async () => { jest.advanceTimersByTime(PROGRESSIVE_STEP_MS); });
      elapsed += PROGRESSIVE_STEP_MS;
      const current = shown();
      if (current.length < full.length) intermediate.push(current);
    }

    expect(intermediate.length).toBeGreaterThanOrEqual(2);
    // Every intermediate snapshot respects whitespace/word boundaries rather than slicing mid-word.
    for (const snap of intermediate) {
      expect(full.startsWith(snap)).toBe(true);
      expect(/\s$/.test(snap)).toBe(true);
    }
    expect(shown()).toBe(full);
    expect(elapsed).toBeLessThanOrEqual(320);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("catches up even very large chunks (+2000 chars) within <= 320ms", async () => {
    const base = "Start.";
    const huge = `${base} ${"paragraph words streaming smoothly ".repeat(65).trim()}`;
    expect(huge.length - base.length).toBeGreaterThan(2000);

    await page.render(createElement(Harness, { text: base, streaming: true }));
    await page.render(createElement(Harness, { text: huge, streaming: true }));
    expect(shown().length).toBeLessThan(huge.length);

    await act(async () => { jest.advanceTimersByTime(320); });
    expect(shown()).toBe(huge);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("extends smoothly without timer starvation when another chunk arrives mid-reveal", async () => {
    const p1 = "Hello.";
    const p2 = `${p1} Here is the first large paragraph arriving in a single transcript write.`;
    const p3 = `${p2} And here is a second large paragraph arriving right before the first finishes.`;

    await page.render(createElement(Harness, { text: p1, streaming: true }));
    await page.render(createElement(Harness, { text: p2, streaming: true }));

    // Arrive halfway through the first 30ms tick: the running tick must still fire on schedule.
    await act(async () => { jest.advanceTimersByTime(15); });
    await page.render(createElement(Harness, { text: p3, streaming: true }));
    await act(async () => { jest.advanceTimersByTime(15); });

    const afterFirstTick = shown();
    expect(afterFirstTick.length).toBeGreaterThan(p1.length);
    expect(afterFirstTick.length).toBeLessThan(p3.length);

    await act(async () => { jest.advanceTimersByTime(320); });
    expect(shown()).toBe(p3);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("flushes immediately when streaming turns false mid-animation", async () => {
    const base = "Hi.";
    const full = `${base} A long paragraph that starts animating while live and completes abruptly.`;

    await page.render(createElement(Harness, { text: base, streaming: true }));
    await page.render(createElement(Harness, { text: full, streaming: true }));
    await act(async () => { jest.advanceTimersByTime(PROGRESSIVE_STEP_MS); });
    expect(shown().length).toBeLessThan(full.length);

    await page.render(createElement(Harness, { text: full, streaming: false }));
    expect(shown()).toBe(full);
    const rendersAfterFlush = renderCount;
    await act(async () => { jest.advanceTimersByTime(500); });
    expect(renderCount).toBe(rendersAfterFlush);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("flushes immediately when text shrinks or is replaced instead of pure prefix extension", async () => {
    const base = "Original prefix:";
    const grown = `${base} Some streaming text that will shortly be replaced or shortened.`;

    await page.render(createElement(Harness, { text: base, streaming: true }));
    await page.render(createElement(Harness, { text: grown, streaming: true }));
    expect(shown()).toBe(base);

    const replaced = "Completely rewritten response with totally different content from the beginning.";
    await page.render(createElement(Harness, { text: replaced, streaming: true }));
    expect(shown()).toBe(replaced);
    const rendersAfterReplace = renderCount;
    await act(async () => { jest.advanceTimersByTime(500); });
    expect(renderCount).toBe(rendersAfterReplace);
    expect(shown()).toBe(replaced);

    await page.render(createElement(Harness, { text: "Short", streaming: true }));
    expect(shown()).toBe("Short");
    const rendersAfterShrink = renderCount;
    await act(async () => { jest.advanceTimersByTime(500); });
    expect(renderCount).toBe(rendersAfterShrink);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("never splits UTF-16 surrogate pairs in unbroken emoji streams and cleans up timers on unmount", async () => {
    const base = "Go:";
    const emojis = base + "🚀".repeat(40);
    const clearTimeoutSpy = spyOn(globalThis, "clearTimeout");
    try {
      await page.render(createElement(Harness, { text: base, streaming: true }));
      await page.render(createElement(Harness, { text: emojis, streaming: true }));

      await act(async () => { jest.advanceTimersByTime(PROGRESSIVE_STEP_MS); });
      const mid = shown();
      expect(mid.length).toBeGreaterThan(base.length);
      const tailCode = mid.charCodeAt(mid.length - 1);
      expect(tailCode >= 0xd800 && tailCode <= 0xdbff).toBe(false);

      clearTimeoutSpy.mockClear();
      // Unmount mid-animation and verify timers are cleared cleanly.
      await page.render(null);
      expect(clearTimeoutSpy).toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      clearTimeoutSpy.mockRestore();
    }
  });

  it("smoothly reveals a freshly arrived one-shot answer when revealOnMount is true even if streaming is false", async () => {
    const answer = "Terminal Claude Code wrote this complete answer in one JSONL entry, and it still reveals smoothly on word boundaries.";
    await page.render(createElement(Harness, { text: answer, streaming: false, revealOnMount: true }));

    // Frame 0 renders the first word chunk immediately (no empty bubble flash) and not the whole block yet.
    const first = shown();
    expect(first.length).toBeGreaterThan(0);
    expect(first.length).toBeLessThan(answer.length);
    expect(answer.startsWith(first)).toBe(true);

    const intermediate: string[] = [first];
    let elapsed = 0;
    const ceiling = REVEAL_MAX_STEPS * PROGRESSIVE_STEP_MS;
    while (shown().length < answer.length && elapsed <= ceiling) {
      await act(async () => { jest.advanceTimersByTime(PROGRESSIVE_STEP_MS); });
      elapsed += PROGRESSIVE_STEP_MS;
      const current = shown();
      if (current.length < answer.length) intermediate.push(current);
    }

    expect(intermediate.length).toBeGreaterThanOrEqual(3);
    for (const snap of intermediate) {
      expect(answer.startsWith(snap)).toBe(true);
      expect(/\s$/.test(snap)).toBe(true);
    }
    expect(shown()).toBe(answer);
    expect(elapsed).toBeLessThanOrEqual(ceiling);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("continues revealOnMount even under prefers-reduced-motion: reduce (CSS fades stay off)", async () => {
    reducedMotion = true;
    const answer = "Reduced motion still reveals newly arrived one-shot answers smoothly on word boundaries.";
    await page.render(createElement(Harness, { text: answer, streaming: false, revealOnMount: true }));
    expect(shown().length).toBeGreaterThan(0);
    expect(shown().length).toBeLessThan(answer.length);
    let elapsed = 0;
    const ceiling = REVEAL_MAX_STEPS * PROGRESSIVE_STEP_MS;
    while (shown().length < answer.length && elapsed <= ceiling) {
      await act(async () => { jest.advanceTimersByTime(PROGRESSIVE_STEP_MS); });
      elapsed += PROGRESSIVE_STEP_MS;
    }
    expect(shown()).toBe(answer);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("shows short one-line answers (< 40 chars) immediately even when revealOnMount is true", async () => {
    const brief = "There are forty books.";
    await page.render(createElement(Harness, { text: brief, streaming: false, revealOnMount: true }));
    expect(shown()).toBe(brief);
    expect(jest.getTimerCount()).toBe(0);
  });
});

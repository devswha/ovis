import { afterEach, expect, it, jest } from "bun:test";
import { openPage } from "./page.fixture.ts";
import { subscribeLiveClock } from "./liveClock.ts";

afterEach(() => { jest.useRealTimers(); });

it("shares elapsed ticks, pauses on invisibility, and catches up on visibility change", async () => {
  const page = openPage();
  jest.useFakeTimers();
  jest.setSystemTime(0);
  const doc = page.container.ownerDocument;
  let hidden = false;
  Object.defineProperty(doc, "visibilityState", { configurable: true, get: () => hidden ? "hidden" : "visible" });
  const first: number[] = [];
  const second: number[] = [];
  const removeFirst = subscribeLiveClock(doc, (now) => first.push(now));
  const removeSecond = subscribeLiveClock(doc, (now) => second.push(now));
  try {
    jest.advanceTimersByTime(1000);
    expect(first).toEqual([1000]);
    expect(second).toEqual([1000]);
    hidden = true;
    doc.dispatchEvent(new page.window.Event("visibilitychange"));
    jest.advanceTimersByTime(3000);
    expect(second).toEqual([1000]);
    removeFirst();
    hidden = false;
    doc.dispatchEvent(new page.window.Event("visibilitychange"));
    expect(first).toEqual([1000]);
    expect(second).toEqual([1000, 4000]);
    jest.advanceTimersByTime(1000);
    expect(second).toEqual([1000, 4000, 5000]);
    removeSecond();
    jest.advanceTimersByTime(1000);
    expect(second).toHaveLength(3);
  } finally {
    removeFirst(); removeSecond();
    await page.close();
  }
});

import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createElement, useLayoutEffect, useRef, useState } from "react";
import { openPage, type Page } from "./page.fixture.ts";
import { observeResize } from "./observeResize.ts";

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  readonly observed = new Set<Element>();
  disconnected = false;
  constructor(private readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this);
  }
  observe(target: Element): void { this.observed.add(target); }
  unobserve(target: Element): void { this.observed.delete(target); }
  disconnect(): void { this.disconnected = true; this.observed.clear(); }
  emit(targets: Element[]): void {
    const entries = targets.map((target) => ({ target }) as ResizeObserverEntry);
    this.callback(entries, this as unknown as ResizeObserver);
  }
}

describe("observeResize", () => {
  let page: Page;
  let savedRO: PropertyDescriptor | undefined;

  beforeEach(() => {
    FakeResizeObserver.instances = [];
    page = openPage();
    savedRO = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
    Object.defineProperty(globalThis, "ResizeObserver", {
      configurable: true,
      writable: true,
      value: FakeResizeObserver,
    });
  });

  afterEach(async () => {
    await page.close();
    if (savedRO) Object.defineProperty(globalThis, "ResizeObserver", savedRO);
    else Reflect.deleteProperty(globalThis, "ResizeObserver");
  });

  it("shares one ResizeObserver across multiple targets and disconnects when the last unsubscribes", () => {
    const a = page.window.document.createElement("div") as unknown as Element;
    const b = page.window.document.createElement("div") as unknown as Element;
    const seen: string[] = [];

    const stopA = observeResize(a, () => seen.push("a"), { sync: false });
    const stopB = observeResize(b, () => seen.push("b"), { sync: false });
    const stopB2 = observeResize(b, () => seen.push("b2"), { sync: false });

    expect(FakeResizeObserver.instances).toHaveLength(1);
    const ro = FakeResizeObserver.instances[0]!;
    expect(ro.observed.size).toBe(2);

    ro.emit([a, b]);
    expect(seen).toEqual(["a", "b", "b2"]);

    stopB();
    expect(ro.observed.has(b)).toBe(true);
    stopB2();
    expect(ro.observed.has(b)).toBe(false);
    expect(ro.disconnected).toBe(false);

    stopA();
    expect(ro.disconnected).toBe(true);
  });

  it("batches multiple sync callbacks into a single flushSync render pass", async () => {
    const heights = new Map<string, number>([["a", 40], ["b", 60], ["c", 80]]);
    const domById = new Map<string, Element>();
    let renders = 0;

    function Box({ id }: { id: string }) {
      const ref = useRef<HTMLDivElement>(null);
      const [h, setH] = useState(() => heights.get(id)!);
      useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        domById.set(id, el);
        return observeResize(el, () => setH(heights.get(id)!));
      }, [id]);
      return createElement("div", { ref, "data-box": id, "data-height": String(h) });
    }

    function Harness() {
      renders += 1;
      return createElement("div", null,
        createElement(Box, { id: "a" }),
        createElement(Box, { id: "b" }),
        createElement(Box, { id: "c" }),
      );
    }

    await page.render(createElement(Harness));
    expect(FakeResizeObserver.instances).toHaveLength(1);
    const ro = FakeResizeObserver.instances[0]!;
    expect(ro.observed.size).toBe(3);

    // Track how many commits happen across all 3 boxes resizing in one notification.
    let childRenders = 0;
    const origGet = heights.get.bind(heights);
    heights.set("a", 120);
    heights.set("b", 180);
    heights.set("c", 240);

    // All three callbacks run BEFORE React commits DOM updates, then flush synchronously in one pass.
    const commitCounts: number[] = [];
    const seenHeights = new Map<string, string>();
    const unsubProbe = observeResize(domById.get("a")!, () => {
      // During the sync batch, DOM hasn't yet flushed box b's update if batched into ONE flushSync!
      seenHeights.set("b-during-a", page.one('[data-box="b"]').getAttribute("data-height") ?? "");
      childRenders += 1;
    });
    commitCounts.push(renders);

    ro.emit([domById.get("a")!, domById.get("b")!, domById.get("c")!]);

    expect(childRenders).toBe(1);
    expect(seenHeights.get("b-during-a")).toBe("60");
    expect(page.one('[data-box="a"]').getAttribute("data-height")).toBe("120");
    expect(page.one('[data-box="b"]').getAttribute("data-height")).toBe("180");
    expect(page.one('[data-box="c"]').getAttribute("data-height")).toBe("240");
    expect(origGet("a")).toBe(120);

    unsubProbe();
    await page.render(null);
    expect(ro.disconnected).toBe(true);
  });

  it("skips callbacks unsubscribed earlier in the same notification", () => {
    const a = page.window.document.createElement("div") as unknown as Element;
    const called: string[] = [];
    let stopSecond = () => {};
    const stopFirst = observeResize(a, () => {
      called.push("first");
      stopSecond();
    }, { sync: false });
    stopSecond = observeResize(a, () => {
      called.push("second");
    }, { sync: false });

    FakeResizeObserver.instances[0]!.emit([a]);
    expect(called).toEqual(["first"]);

    stopFirst();
    stopSecond();
  });

  it("returns a safe no-op when ResizeObserver is absent", () => {
    Reflect.deleteProperty(globalThis, "ResizeObserver");
    const el = page.window.document.createElement("div") as unknown as Element;
    const stop = observeResize(el, () => {});
    expect(() => stop()).not.toThrow();
  });
});

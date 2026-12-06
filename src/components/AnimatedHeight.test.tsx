import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createElement } from "react";
import { openPage, type Page } from "../lib/page.fixture.ts";
import { AnimatedHeight } from "./AnimatedHeight.tsx";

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
    this.callback(targets.map((target) => ({ target }) as ResizeObserverEntry), this as unknown as ResizeObserver);
  }
}

describe("AnimatedHeight", () => {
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

  it("shares a single ResizeObserver across multiple open AnimatedHeight instances", async () => {
    await page.render(createElement("div", null,
      createElement(AnimatedHeight, { open: true, children: createElement("p", null, "one") }),
      createElement(AnimatedHeight, { open: true, children: createElement("p", null, "two") }),
      createElement(AnimatedHeight, { open: true, children: createElement("p", null, "three") }),
    ));

    expect(FakeResizeObserver.instances).toHaveLength(1);
    const ro = FakeResizeObserver.instances[0]!;
    expect(ro.observed.size).toBe(3);

    await page.render(null);
    expect(ro.disconnected).toBe(true);
  });
});

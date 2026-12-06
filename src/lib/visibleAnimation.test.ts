import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { openPage, type Page } from "./page.fixture.ts";
import { observeVisibleAnimation, VISIBLE_ANIMATION_VAR } from "./visibleAnimation.ts";

class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];
  readonly observed = new Set<Element>();
  disconnected = false;
  constructor(private readonly callback: IntersectionObserverCallback) {
    FakeIntersectionObserver.instances.push(this);
  }
  observe(target: Element): void { this.observed.add(target); }
  unobserve(target: Element): void { this.observed.delete(target); }
  disconnect(): void { this.disconnected = true; this.observed.clear(); }
  emit(updates: Array<{ target: Element; isIntersecting: boolean }>): void {
    const entries = updates.map(({ target, isIntersecting }) => ({
      target,
      isIntersecting,
    }) as IntersectionObserverEntry);
    this.callback(entries, this as unknown as IntersectionObserver);
  }
}

describe("visibleAnimation", () => {
  let page: Page;
  let visibilityState: DocumentVisibilityState;
  let reducedMotion: boolean;
  let motionListeners: Set<() => void>;
  let savedIO: PropertyDescriptor | undefined;

  beforeEach(() => {
    FakeIntersectionObserver.instances = [];
    page = openPage();
    visibilityState = "visible";
    reducedMotion = false;
    motionListeners = new Set();
    savedIO = Object.getOwnPropertyDescriptor(globalThis, "IntersectionObserver");

    Object.defineProperty(page.window.document, "visibilityState", {
      configurable: true,
      get: () => visibilityState,
    });
    Object.defineProperty(page.window, "matchMedia", {
      configurable: true,
      writable: true,
      value: () => ({
        get matches() { return reducedMotion; },
        addEventListener: (_type: string, listener: () => void) => { motionListeners.add(listener); },
        removeEventListener: (_type: string, listener: () => void) => { motionListeners.delete(listener); },
      }),
    });
    Object.defineProperty(globalThis, "IntersectionObserver", {
      configurable: true,
      writable: true,
      value: FakeIntersectionObserver,
    });
  });

  afterEach(async () => {
    await page.close();
    if (savedIO) Object.defineProperty(globalThis, "IntersectionObserver", savedIO);
    else Reflect.deleteProperty(globalThis, "IntersectionObserver");
  });

  const makeEl = () => {
    const el = page.window.document.createElement("span") as unknown as HTMLElement;
    page.container.appendChild(el as unknown as Node);
    return el;
  };

  it("shares a single IntersectionObserver across elements and toggles paused/running on intersection", () => {
    const a = makeEl();
    const b = makeEl();
    const stopA = observeVisibleAnimation(a);
    const stopB = observeVisibleAnimation(b);

    expect(FakeIntersectionObserver.instances).toHaveLength(1);
    const io = FakeIntersectionObserver.instances[0]!;
    expect(io.observed.size).toBe(2);
    expect(a.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("running");
    expect(b.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("running");

    io.emit([{ target: a, isIntersecting: false }]);
    expect(a.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("paused");
    expect(b.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("running");

    io.emit([{ target: a, isIntersecting: true }]);
    expect(a.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("running");

    stopA();
    expect(a.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("");
    expect(io.observed.has(a)).toBe(false);
    expect(io.disconnected).toBe(false);

    stopB();
    expect(b.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("");
    expect(io.disconnected).toBe(true);
    expect(motionListeners.size).toBe(0);
  });

  it("pauses all registered elements while the document is hidden and resumes only intersecting ones", () => {
    const a = makeEl();
    const b = makeEl();
    const stopA = observeVisibleAnimation(a);
    const stopB = observeVisibleAnimation(b);
    const io = FakeIntersectionObserver.instances[0]!;
    io.emit([{ target: b, isIntersecting: false }]);

    visibilityState = "hidden";
    page.window.document.dispatchEvent(new page.window.Event("visibilitychange"));
    expect(a.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("paused");
    expect(b.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("paused");

    visibilityState = "visible";
    page.window.document.dispatchEvent(new page.window.Event("visibilitychange"));
    expect(a.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("running");
    expect(b.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("paused");

    stopA();
    stopB();
  });

  it("pauses animations when prefers-reduced-motion matches and responds to media changes", () => {
    reducedMotion = true;
    const el = makeEl();
    const stop = observeVisibleAnimation(el);
    expect(el.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("paused");

    reducedMotion = false;
    for (const listener of motionListeners) listener();
    expect(el.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("running");

    reducedMotion = true;
    for (const listener of motionListeners) listener();
    expect(el.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("paused");

    stop();
  });

  it("degrades gracefully when IntersectionObserver is unavailable while still tracking visibility", () => {
    Reflect.deleteProperty(globalThis, "IntersectionObserver");
    Object.defineProperty(page.window, "IntersectionObserver", { configurable: true, value: undefined });

    const el = makeEl();
    const stop = observeVisibleAnimation(el);
    expect(el.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("running");

    visibilityState = "hidden";
    page.window.document.dispatchEvent(new page.window.Event("visibilitychange"));
    expect(el.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("paused");

    visibilityState = "visible";
    page.window.document.dispatchEvent(new page.window.Event("visibilitychange"));
    expect(el.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("running");

    stop();
    expect(el.style.getPropertyValue(VISIBLE_ANIMATION_VAR)).toBe("");
  });
});

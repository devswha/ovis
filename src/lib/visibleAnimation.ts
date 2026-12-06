import { useCallback } from "react";

export const VISIBLE_ANIMATION_VAR = "--visible-animation-state";

type PlayState = "running" | "paused";

interface Entry {
  intersecting: boolean;
  state: PlayState | null;
  count: number;
}

const entries = new Map<HTMLElement, Entry>();
let observer: IntersectionObserver | null = null;
let observerCtor: typeof IntersectionObserver | null = null;
let activeDoc: Document | null = null;
let mediaQuery: MediaQueryList | null = null;
let pageVisible = true;
let reducedMotion = false;

function applyState(element: HTMLElement, entry: Entry): void {
  const next: PlayState = pageVisible && !reducedMotion && entry.intersecting ? "running" : "paused";
  if (entry.state === next) return;
  entry.state = next;
  element.style.setProperty(VISIBLE_ANIMATION_VAR, next);
}

function syncAll(): void {
  for (const [element, entry] of entries) applyState(element, entry);
}

function onVisibilityChange(): void {
  pageVisible = activeDoc === null || activeDoc.visibilityState !== "hidden";
  syncAll();
}

function onMotionChange(): void {
  reducedMotion = mediaQuery?.matches === true;
  syncAll();
}

function onIntersect(ioEntries: IntersectionObserverEntry[]): void {
  for (const ioEntry of ioEntries) {
    const target = ioEntry.target as HTMLElement;
    const entry = entries.get(target);
    if (!entry) continue;
    entry.intersecting = ioEntry.isIntersecting;
    applyState(target, entry);
  }
}

function attachGlobals(doc: Document | null): void {
  activeDoc = doc;
  pageVisible = doc === null || doc.visibilityState !== "hidden";
  doc?.addEventListener("visibilitychange", onVisibilityChange);

  const win = typeof window !== "undefined" ? window : doc?.defaultView ?? null;
  if (win !== null && typeof win.matchMedia === "function") {
    mediaQuery = win.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotion = mediaQuery?.matches === true;
    mediaQuery?.addEventListener?.("change", onMotionChange);
  } else {
    mediaQuery = null;
    reducedMotion = false;
  }

  const IO = typeof IntersectionObserver === "function"
    ? IntersectionObserver
    : (win as (Window & { IntersectionObserver?: typeof IntersectionObserver }) | null)?.IntersectionObserver;
  if (typeof IO === "function") {
    observerCtor = IO;
    observer = new IO(onIntersect);
  } else {
    observerCtor = null;
    observer = null;
  }
}

function detachGlobals(): void {
  observer?.disconnect();
  observer = null;
  observerCtor = null;
  activeDoc?.removeEventListener("visibilitychange", onVisibilityChange);
  activeDoc = null;
  mediaQuery?.removeEventListener?.("change", onMotionChange);
  mediaQuery = null;
  pageVisible = true;
  reducedMotion = false;
}

/**
 * Registers an element on a shared IntersectionObserver + visibilitychange + prefers-reduced-motion
 * tracker that sets `--visible-animation-state` to `running` or `paused`, so off-viewport and
 * background-tab CSS animations draw zero compositor frames.
 */
export function observeVisibleAnimation(element: HTMLElement): () => void {
  const existing = entries.get(element);
  if (existing) {
    existing.count += 1;
  } else {
    const doc = typeof document !== "undefined" ? document : element.ownerDocument;
    if (entries.size === 0) {
      attachGlobals(doc);
    } else if (typeof IntersectionObserver === "function" && observerCtor !== IntersectionObserver) {
      observer?.disconnect();
      observerCtor = IntersectionObserver;
      observer = new IntersectionObserver(onIntersect);
      for (const el of entries.keys()) observer.observe(el);
    }
    const entry: Entry = { intersecting: true, state: null, count: 1 };
    entries.set(element, entry);
    applyState(element, entry);
    observer?.observe(element);
  }

  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    const current = entries.get(element);
    if (!current) return;
    current.count -= 1;
    if (current.count > 0) return;
    entries.delete(element);
    observer?.unobserve(element);
    element.style.removeProperty(VISIBLE_ANIMATION_VAR);
    if (entries.size === 0) detachGlobals();
  };
}

/** React ref callback that tracks an element while `active` is true and cleans up when false or unmounted. */
export function useVisibleAnimation(active = true): (node: HTMLElement | null) => (() => void) | void {
  return useCallback((node: HTMLElement | null) => {
    if (!active || node === null) return;
    return observeVisibleAnimation(node);
  }, [active]);
}

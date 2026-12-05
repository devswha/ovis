import { useCallback, useLayoutEffect, useRef } from "react";

type ClockListener = (now: number) => void;

const TICK_MS = 1000;

const listeners = new Set<ClockListener>();
let timer: ReturnType<typeof setInterval> | null = null;
let activeDoc: Document | null = null;

function notify(): void {
  if (activeDoc !== null && activeDoc.visibilityState === "hidden") return;
  const now = Date.now();
  for (const listener of [...listeners]) {
    if (listeners.has(listener)) listener(now);
  }
}

function onVisibilityChange(): void {
  if (activeDoc !== null && activeDoc.visibilityState !== "hidden") notify();
}

function startClock(): void {
  if (timer !== null) return;
  activeDoc = typeof document !== "undefined" ? document : null;
  activeDoc?.addEventListener("visibilitychange", onVisibilityChange);
  timer = globalThis.setInterval(notify, TICK_MS);
}

function stopClock(): void {
  if (timer !== null) {
    globalThis.clearInterval(timer);
    timer = null;
  }
  activeDoc?.removeEventListener("visibilitychange", onVisibilityChange);
  activeDoc = null;
}

/**
 * Subscribes to a single shared 1-second clock that runs only while at least one
 * listener is active, pauses ticks while the tab is hidden, and flushes immediately
 * when the tab becomes visible again.
 */
export function subscribeLiveClock(listener: ClockListener): () => void {
  const wasEmpty = listeners.size === 0;
  listeners.add(listener);
  if (wasEmpty) startClock();

  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    listeners.delete(listener);
    if (listeners.size === 0) stopClock();
  };
}

/** Current subscriber count (exposed for diagnostics and tests). */
export function liveClockSubscriberCount(): number {
  return listeners.size;
}

/**
 * Attaches a ref callback that writes a formatted elapsed duration directly to
 * `node.textContent` on every shared 1-second tick — zero React re-renders per second.
 */
export function useLiveElapsedRef<T extends HTMLElement = HTMLSpanElement>(
  startMs: number | null,
  format: (ms: number) => string | null,
): (node: T | null) => void {
  const validStart = startMs !== null && Number.isFinite(startMs) ? startMs : null;
  const nodeRef = useRef<T | null>(null);
  const formatRef = useRef(format);
  formatRef.current = format;
  const startRef = useRef<number | null>(validStart);
  startRef.current = validStart;
  const unsubRef = useRef<(() => void) | null>(null);

  const write = useCallback((now: number) => {
    const node = nodeRef.current;
    if (node === null) return;
    const start = startRef.current;
    const next = start === null ? "" : formatRef.current(now - start) ?? "";
    if (node.textContent !== next) node.textContent = next;
  }, []);

  const syncSubscription = useCallback(() => {
    const shouldSubscribe = nodeRef.current !== null && startRef.current !== null;
    if (shouldSubscribe && unsubRef.current === null) {
      unsubRef.current = subscribeLiveClock(write);
    } else if (!shouldSubscribe && unsubRef.current !== null) {
      unsubRef.current();
      unsubRef.current = null;
    }
  }, [write]);

  useLayoutEffect(() => {
    write(Date.now());
    syncSubscription();
  });

  useLayoutEffect(() => () => {
    unsubRef.current?.();
    unsubRef.current = null;
  }, []);

  return useCallback((node: T | null) => {
    nodeRef.current = node;
    if (node !== null) write(Date.now());
    syncSubscription();
  }, [write, syncSubscription]);
}

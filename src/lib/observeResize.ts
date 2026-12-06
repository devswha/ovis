import { flushSync } from "react-dom";

export type ResizeCallback = (entry: ResizeObserverEntry) => void;

export interface ObserveResizeOptions {
  /** Batch callbacks from each ResizeObserver notification inside one `flushSync` pass (default: `true`). */
  sync?: boolean;
}

interface Listener {
  readonly callback: ResizeCallback;
  readonly sync: boolean;
}

const listenersByTarget = new Map<Element, Set<Listener>>();
let sharedObserver: ResizeObserver | null = null;
let sharedCtor: typeof ResizeObserver | null = null;

function handleEntries(entries: ResizeObserverEntry[]): void {
  const latestByTarget = new Map<Element, ResizeObserverEntry>();
  for (const entry of entries) latestByTarget.set(entry.target, entry);

  const syncBatch: Array<{ entry: ResizeObserverEntry; listener: Listener; target: Element }> = [];
  const asyncBatch: Array<{ entry: ResizeObserverEntry; listener: Listener; target: Element }> = [];

  for (const [target, entry] of latestByTarget) {
    const set = listenersByTarget.get(target);
    if (!set) continue;
    for (const listener of [...set]) {
      if (listener.sync) syncBatch.push({ entry, listener, target });
      else asyncBatch.push({ entry, listener, target });
    }
  }

  if (syncBatch.length > 0) {
    flushSync(() => {
      for (const { entry, listener, target } of syncBatch) {
        if (listenersByTarget.get(target)?.has(listener)) listener.callback(entry);
      }
    });
  }

  for (const { entry, listener, target } of asyncBatch) {
    if (listenersByTarget.get(target)?.has(listener)) listener.callback(entry);
  }
}

function ensureObserver(): ResizeObserver | null {
  if (typeof ResizeObserver !== "function") return null;
  if (sharedObserver !== null && sharedCtor === ResizeObserver) return sharedObserver;
  sharedObserver?.disconnect();
  sharedCtor = ResizeObserver;
  sharedObserver = new ResizeObserver(handleEntries);
  for (const target of listenersByTarget.keys()) sharedObserver.observe(target);
  return sharedObserver;
}

/**
 * Observes `element` via a single shared `ResizeObserver`.
 * All pending `sync: true` callbacks in a notification run inside ONE `flushSync` pass.
 */
export function observeResize(
  element: Element,
  callback: ResizeCallback,
  options: ObserveResizeOptions = {},
): () => void {
  const observer = ensureObserver();
  if (observer === null) return () => {};

  const listener: Listener = { callback, sync: options.sync ?? true };
  let set = listenersByTarget.get(element);
  if (!set) {
    set = new Set();
    listenersByTarget.set(element, set);
    observer.observe(element);
  }
  set.add(listener);

  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    const current = listenersByTarget.get(element);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      listenersByTarget.delete(element);
      sharedObserver?.unobserve(element);
      if (listenersByTarget.size === 0) {
        sharedObserver?.disconnect();
        sharedObserver = null;
        sharedCtor = null;
      }
    }
  };
}

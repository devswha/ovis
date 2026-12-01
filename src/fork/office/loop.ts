import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

/**
 * An endless motion of the office, its pets and the friends, run by the Web Animations API, not a CSS animation: a CSS
 * animation fires animationiteration at every lap, and React listens for it at the root, so the browser wakes the main
 * thread and restyles at each lap of each loop. Animated this way, a loop of transform or opacity runs on the GPU alone.
 * None runs under reduced motion; one off the screen holds still until it shows again (a hidden page draws nothing).
 */
export interface LoopSpec {
  keyframes: Keyframe[];
  /** one lap, ms */
  duration: number;
  easing: string;
  direction?: PlaybackDirection;
  /** where in its lap it starts, ms */
  at?: number;
}

/** duck.js's .loop(): between two values, a step each half of its period */
export const swing = (property: "transform" | "opacity", from: string | number, to: string | number, period: number): LoopSpec => ({
  keyframes: [{ [property]: from }, { [property]: to }], duration: period / 2, easing: "steps(2, jump-none)", direction: "alternate",
});

/** hidden for the first `share` of each lap, then shown in one step until the lap ends */
export const pop = (share: number, period: number): LoopSpec => ({
  keyframes: [{ opacity: 0, easing: "step-end" }, { opacity: 1, offset: share }, { opacity: 1 }], duration: period, easing: "linear",
});

const motionQuery = (): MediaQueryList | null => typeof window === "undefined" || !window.matchMedia ? null : window.matchMedia("(prefers-reduced-motion: reduce)");
function subscribeMotion(change: () => void): () => void {
  const query = motionQuery();
  query?.addEventListener("change", change);
  return () => query?.removeEventListener("change", change);
}
const reducedMotion = (): boolean => motionQuery()?.matches === true;

/** whether this device asks for reduced motion, live */
export const useReducedMotion = (): boolean => useSyncExternalStore(subscribeMotion, reducedMotion, () => false);

// one observer for every loop: an element off the screen pauses its loops, back on it plays them
const running = new Map<Element, Set<Animation>>();
let watcher: IntersectionObserver | null = null;
function watch(element: Element, animation: Animation): () => void {
  if (typeof IntersectionObserver === "undefined") return () => {};
  watcher ??= new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) for (const each of running.get(target) ?? []) if (isIntersecting) each.play(); else each.pause();
  });
  const set = running.get(element) ?? new Set<Animation>();
  if (set.size === 0) { running.set(element, set); watcher.observe(element); }
  set.add(animation);
  return () => {
    set.delete(animation);
    if (set.size > 0) return;
    running.delete(element);
    watcher?.unobserve(element);
  };
}

/**
 * The element a ref callback names loops by `spec` while it is there and motion is wanted; null holds it still. The loop
 * starts again only when the spec changes, by value.
 */
export function useLoop<T extends Element>(spec: LoopSpec | null): (element: T | null) => void {
  const reduced = useReducedMotion();
  const key = spec === null || reduced ? "" : JSON.stringify(spec);
  const element = useRef<T | null>(null);
  const current = useRef(key);
  current.current = key;
  const live = useRef<{ key: string; stop: () => void } | null>(null);
  const start = useCallback((node: T | null, next: string) => {
    if (live.current?.key === next && element.current === node) return;
    live.current?.stop();
    live.current = null;
    element.current = node;
    if (node === null || next === "" || typeof node.animate !== "function") return;
    const { keyframes, duration, easing, direction, at }: LoopSpec = JSON.parse(next);
    const animation = node.animate(keyframes, { duration, easing, direction, iterations: Infinity });
    // a cancel rejects its finish, which an endless loop never reaches: nothing waits on it
    animation.finished.catch(() => {});
    if (at !== undefined) animation.currentTime = at;
    const unwatch = watch(node, animation);
    live.current = { key: next, stop: () => { unwatch(); animation.cancel(); } };
  }, []);
  useEffect(() => { start(element.current, key); }, [key, start]);
  useEffect(() => () => { live.current?.stop(); live.current = null; }, []);
  return useCallback((node: T | null) => { start(node, current.current); }, [start]);
}

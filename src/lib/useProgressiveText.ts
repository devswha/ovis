import { useEffect, useRef, useState } from "react";

/** Minimum appended delta (chars) before progressive word-boundary reveal activates. */
export const PROGRESSIVE_MIN_DELTA = 24;
/** Timer cadence per reveal step (~33fps, bounded to at most MAX_STEPS * STEP_MS = 300ms <= 320ms). */
export const PROGRESSIVE_STEP_MS = 30;
/** Maximum steps to catch up any single live streaming chunk so even huge paragraphs settle within <= 320ms. */
export const PROGRESSIVE_MAX_STEPS = 10;

const WORD_LOOKAHEAD = 16;
const WORD_LOOKBACK = 12;

interface AnimState {
  timer: ReturnType<typeof globalThis.setTimeout> | null;
  target: string;
  shownLen: number;
  stepsLeft: number;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function snapToWordBoundary(text: string, currentLen: number, rawTarget: number): number {
  if (rawTarget >= text.length) return text.length;
  const forwardLimit = Math.min(text.length, rawTarget + WORD_LOOKAHEAD);
  for (let i = rawTarget; i < forwardLimit; i += 1) {
    if (/\s/.test(text[i]!)) return i + 1;
  }
  if (forwardLimit === text.length) return text.length;
  const backwardLimit = Math.max(currentLen + 1, rawTarget - WORD_LOOKBACK);
  for (let i = rawTarget - 1; i >= backwardLimit; i -= 1) {
    if (/\s/.test(text[i]!)) return i + 1;
  }
  // Never split a UTF-16 surrogate pair (emoji / astral characters).
  let cut = rawTarget;
  const code = text.charCodeAt(cut - 1);
  if (code >= 0xd800 && code <= 0xdbff && cut < text.length) cut += 1;
  return cut;
}

/**
 * Smoothly reveals coarse live streaming chunks (e.g. whole paragraphs appended to an in-flight turn
 * at once) on word boundaries within a strict <= 320ms budget.
 *
 * - Never animates on initial mount (zero fake latency on settled or one-shot turns).
 * - Respects `prefers-reduced-motion: reduce`.
 * - Flushes immediately when `streaming` turns false, text shrinks, or text stops extending the
 *   previous text as a pure prefix.
 */
export function useProgressiveText(text: string, streaming: boolean): string {
  const reducedMotion = prefersReducedMotion();
  const [, setTick] = useState(0);

  const committedRef = useRef<{ text: string; shownLen: number } | null>(null);
  const animRef = useRef<AnimState | null>(null);

  if (committedRef.current === null || animRef.current === null) {
    committedRef.current = { text, shownLen: text.length };
    animRef.current = {
      timer: null,
      target: text,
      shownLen: text.length,
      stepsLeft: 0,
    };
  }

  // Compute display length synchronously for this render so flushing (streaming=false, reduced
  // motion, edit/shrink) takes effect immediately with zero flash.
  const prev = committedRef.current;
  const animState = animRef.current;
  let shownLen: number;
  let stepsLeft: number;
  let shouldAnimate: boolean;

  if (!streaming || reducedMotion) {
    shownLen = text.length;
    stepsLeft = 0;
    shouldAnimate = false;
  } else if (text === prev.text) {
    shownLen = Math.min(prev.shownLen, text.length);
    shouldAnimate = shownLen < text.length;
    stepsLeft = shouldAnimate ? animState.stepsLeft : 0;
  } else {
    const isPrefixExtension = text.length > prev.text.length && text.startsWith(prev.text);
    const currentShown = Math.min(prev.shownLen, prev.text.length);
    if (!isPrefixExtension) {
      shownLen = text.length;
      stepsLeft = 0;
      shouldAnimate = false;
    } else {
      const remaining = text.length - currentShown;
      if (currentShown >= prev.text.length && remaining < PROGRESSIVE_MIN_DELTA) {
        shownLen = text.length;
        stepsLeft = 0;
        shouldAnimate = false;
      } else {
        shownLen = currentShown;
        stepsLeft = Math.min(PROGRESSIVE_MAX_STEPS, Math.max(1, Math.ceil(remaining / PROGRESSIVE_MIN_DELTA)));
        shouldAnimate = shownLen < text.length;
      }
    }
  }

  useEffect(() => {
    const anim = animRef.current!;
    committedRef.current = { text, shownLen };
    anim.target = text;
    anim.shownLen = shownLen;
    anim.stepsLeft = stepsLeft;

    if (!shouldAnimate) {
      if (anim.timer !== null) {
        globalThis.clearTimeout(anim.timer);
        anim.timer = null;
      }
      return;
    }

    // Keep any already-running tick timer alive when a new prefix chunk extends the target so
    // rapid updates never starve the reveal loop.
    if (anim.timer !== null) return;

    const tick = () => {
      const current = animRef.current!;
      current.timer = null;
      if (current.shownLen >= current.target.length) return;
      const remaining = current.target.length - current.shownLen;
      const remainingSteps = Math.max(1, current.stepsLeft);
      const nextLen =
        remainingSteps <= 1
          ? current.target.length
          : snapToWordBoundary(
              current.target,
              current.shownLen,
              current.shownLen + Math.ceil(remaining / remainingSteps),
            );
      current.shownLen = nextLen;
      current.stepsLeft = nextLen >= current.target.length ? 0 : remainingSteps - 1;
      committedRef.current = { text: current.target, shownLen: nextLen };
      setTick((value) => value + 1);
      if (nextLen < current.target.length) {
        current.timer = globalThis.setTimeout(tick, PROGRESSIVE_STEP_MS);
      }
    };

    anim.timer = globalThis.setTimeout(tick, PROGRESSIVE_STEP_MS);
  }, [text, streaming, reducedMotion, shouldAnimate, shownLen, stepsLeft]);

  useEffect(() => {
    return () => {
      const anim = animRef.current;
      if (anim !== null && anim.timer !== null) {
        globalThis.clearTimeout(anim.timer);
        anim.timer = null;
      }
    };
  }, []);

  return shownLen >= text.length ? text : text.slice(0, shownLen);
}

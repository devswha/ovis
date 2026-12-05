import { useEffect, useRef, useState } from "react";

/** Minimum appended delta (chars) before progressive word-boundary reveal activates. */
export const PROGRESSIVE_MIN_DELTA = 24;
/** Timer cadence per reveal step (~33fps, bounded to at most MAX_STEPS * STEP_MS = 300ms <= 320ms). */
export const PROGRESSIVE_STEP_MS = 30;
/** Maximum steps to catch up any single live streaming chunk so even huge paragraphs settle within <= 320ms. */
export const PROGRESSIVE_MAX_STEPS = 10;
/** Minimum characters before one-shot fresh-answer reveal animates on mount (short one-liners appear intact). */
export const REVEAL_MIN_CHARS = 40;
/** Target characters revealed per step for one-shot newly arrived answers (~330 chars/sec). */
export const REVEAL_CHARS_PER_STEP = 10;
/** Maximum steps for a one-shot newly arrived answer (~3.3s ceiling so long replies reveal smoothly without dragging). */
export const REVEAL_MAX_STEPS = 110;

const WORD_LOOKAHEAD = 16;
const WORD_LOOKBACK = 12;

export interface ProgressiveTextOptions {
  /**
   * When true, a newly arrived assistant answer mounted on an active visible pane reveals smoothly
   * on word boundaries even if `streaming` is false (e.g. terminal JSONL transcripts writing completed
   * turns in one block). Never activates on initial pane load, tab switches, or `prefers-reduced-motion`.
   */
  readonly revealOnMount?: boolean;
}

interface AnimState {
  timer: ReturnType<typeof globalThis.setTimeout> | null;
  target: string;
  shownLen: number;
  stepsLeft: number;
  revealingMount: boolean;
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
 * Smoothly reveals coarse live chunks (e.g. whole paragraphs appended to a transcript at once) on
 * word boundaries within a strict <= 320ms budget, and optionally reveals freshly arrived one-shot
 * assistant answers on mount within a <= 1.15s ceiling.
 *
 * - Never animates on initial mount unless `options.revealOnMount` is explicitly true.
 * - Never animates when `prefers-reduced-motion: reduce` is active.
 * - Flushes immediately if text shrinks or stops extending the previous text as a pure prefix.
 */
export function useProgressiveText(text: string, streaming: boolean, options?: ProgressiveTextOptions): string {
  const reducedMotion = prefersReducedMotion();
  const [, setTick] = useState(0);

  // Authoritative last-committed text & revealed length. Starts at full text on mount unless
  // `revealOnMount` explicitly marks a newly arrived live answer on an already-loaded pane.
  const committedRef = useRef<{ text: string; shownLen: number } | null>(null);
  const animRef = useRef<AnimState | null>(null);

  if (committedRef.current === null || animRef.current === null) {
    const startReveal = options?.revealOnMount === true && !reducedMotion && text.length >= REVEAL_MIN_CHARS;
    if (startReveal) {
      const totalSteps = Math.min(REVEAL_MAX_STEPS, Math.max(4, Math.ceil(text.length / REVEAL_CHARS_PER_STEP)));
      const firstLen = snapToWordBoundary(text, 0, Math.ceil(text.length / totalSteps));
      const initialStepsLeft = firstLen >= text.length ? 0 : Math.max(1, totalSteps - 1);
      committedRef.current = { text, shownLen: firstLen };
      animRef.current = {
        timer: null,
        target: text,
        shownLen: firstLen,
        stepsLeft: initialStepsLeft,
        revealingMount: firstLen < text.length,
      };
    } else {
      committedRef.current = { text, shownLen: text.length };
      animRef.current = {
        timer: null,
        target: text,
        shownLen: text.length,
        stepsLeft: 0,
        revealingMount: false,
      };
    }
  }

  // Compute display length synchronously for this render so flushing (streaming=false when not
  // doing a mount reveal, reduced motion, edit/shrink) takes effect immediately with zero flash.
  const prev = committedRef.current;
  const animState = animRef.current;
  let shownLen: number;
  let stepsLeft: number;
  let shouldAnimate: boolean;
  let nextRevealingMount = animState.revealingMount;

  if (reducedMotion || (!streaming && !animState.revealingMount)) {
    shownLen = text.length;
    stepsLeft = 0;
    shouldAnimate = false;
    nextRevealingMount = false;
  } else if (text === prev.text) {
    shownLen = Math.min(prev.shownLen, text.length);
    shouldAnimate = shownLen < text.length;
    stepsLeft = shouldAnimate ? animState.stepsLeft : 0;
    if (!shouldAnimate) nextRevealingMount = false;
  } else {
    const isPrefixExtension = text.length > prev.text.length && text.startsWith(prev.text);
    const currentShown = Math.min(prev.shownLen, prev.text.length);
    if (!isPrefixExtension) {
      shownLen = text.length;
      stepsLeft = 0;
      shouldAnimate = false;
      nextRevealingMount = false;
    } else {
      const remaining = text.length - currentShown;
      if (!animState.revealingMount && currentShown >= prev.text.length && remaining < PROGRESSIVE_MIN_DELTA) {
        shownLen = text.length;
        stepsLeft = 0;
        shouldAnimate = false;
      } else {
        shownLen = currentShown;
        const maxSteps = animState.revealingMount ? REVEAL_MAX_STEPS : PROGRESSIVE_MAX_STEPS;
        const stepSize = animState.revealingMount ? REVEAL_CHARS_PER_STEP : PROGRESSIVE_MIN_DELTA;
        stepsLeft = Math.min(maxSteps, Math.max(1, Math.ceil(remaining / stepSize)));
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
    anim.revealingMount = nextRevealingMount;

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
      if (current.shownLen >= current.target.length) {
        current.revealingMount = false;
        return;
      }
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
      if (nextLen >= current.target.length) current.revealingMount = false;
      committedRef.current = { text: current.target, shownLen: nextLen };
      setTick((value) => value + 1);
      if (nextLen < current.target.length) {
        current.timer = globalThis.setTimeout(tick, PROGRESSIVE_STEP_MS);
      }
    };

    anim.timer = globalThis.setTimeout(tick, PROGRESSIVE_STEP_MS);
  }, [text, streaming, reducedMotion, shouldAnimate, shownLen, stepsLeft, nextRevealingMount]);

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

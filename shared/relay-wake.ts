/**
 * Detects OS sleep/wake transitions by comparing wall-clock time (`Date.now`) against a monotonic
 * clock (`performance.now` / `MuxClock`) on a periodic tick.
 *
 * Two platform behaviors are handled:
 * - Monotonic clock pauses during sleep (macOS, Linux CLOCK_MONOTONIC): wall time jumps ahead of
 *   monotonic time by more than `jumpMs`.
 * - Monotonic clock keeps advancing while timers freeze (Windows, Linux CLOCK_BOOTTIME): a
 *   `checkMs` timer fires more than `checkMs + jumpMs` later on the monotonic clock.
 *
 * Backwards wall-clock adjustments (e.g. NTP stepping back) are ignored.
 */
import type { MuxClock } from "./relay-mux-engine.ts";

export const WAKE_CHECK_MS = 5_000;
export const WAKE_JUMP_MS = 10_000;

export interface WakeDetectorOptions {
  readonly clock: MuxClock;
  readonly wallNow?: () => number;
  readonly checkMs?: number;
  readonly jumpMs?: number;
  readonly onWake: () => void;
}

export interface WakeDetector {
  stop(): void;
}

export function startWakeDetector(options: WakeDetectorOptions): WakeDetector {
  const { clock, onWake } = options;
  const wallNow = options.wallNow ?? Date.now;
  const checkMs = options.checkMs ?? WAKE_CHECK_MS;
  const jumpMs = options.jumpMs ?? WAKE_JUMP_MS;
  let lastMono = clock.now();
  let lastWall = wallNow();
  let stopped = false;
  let cancel: (() => void) | undefined;

  const arm = (): void => {
    if (stopped) return;
    cancel = clock.setTimeout(tick, checkMs);
  };

  const tick = (): void => {
    cancel = undefined;
    if (stopped) return;
    const mono = clock.now();
    const wall = wallNow();
    const monoDelta = mono - lastMono;
    const wallDelta = wall - lastWall;
    lastMono = mono;
    lastWall = wall;
    const wallAhead = wallDelta > 0 && (wallDelta - monoDelta) > jumpMs;
    const timerOverslept = monoDelta > checkMs + jumpMs;
    arm();
    if (wallAhead || timerOverslept) onWake();
  };

  arm();
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      cancel?.();
      cancel = undefined;
    },
  };
}

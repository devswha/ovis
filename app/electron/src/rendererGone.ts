/** the page loads again at most once in this long */
export const RELOAD_GAP_MS = 30_000;

/**
 * What the main window does when its page's renderer dies (out of memory, a crash, killed): Electron leaves the window
 * black until the app restarts, so the page loads again. At most once in RELOAD_GAP_MS: a page that dies again sooner
 * loads again once that time is up, so one that cannot run never loads in a tight loop, nor is ever left black. A
 * renderer ending cleanly (the window closing) is no death. Answers how long until the page loads again; null when a
 * load is already waiting, or for a clean end.
 */
export function rendererGone(
  reload: () => void,
  now: () => number = Date.now,
  later: (run: () => void, ms: number) => void = (run, ms) => { setTimeout(run, ms); },
): (details: { reason: string }) => number | null {
  let last = -Infinity;
  let waiting = false;
  const run = () => {
    waiting = false;
    last = now();
    reload();
  };
  return ({ reason }) => {
    if (reason === "clean-exit" || waiting) return null;
    const wait = Math.max(0, last + RELOAD_GAP_MS - now());
    if (wait === 0) run();
    else {
      waiting = true;
      later(run, wait);
    }
    return wait;
  };
}

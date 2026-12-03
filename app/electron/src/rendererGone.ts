/** a page that dies again within this long of being loaded again is not loaded again */
export const RELOAD_GAP_MS = 30_000;

/**
 * What the main window does when its page's renderer dies (out of memory, a crash, killed): Electron leaves the window
 * black until the app restarts. The page loads again; one that dies again within RELOAD_GAP_MS of that gets the app's
 * own connect page instead, and one that dies again within RELOAD_GAP_MS of that is left as it is, so a page that
 * cannot run never loads in a loop. A renderer ending cleanly (the window closing) is no death.
 */
export function rendererGone(page: { reload(): void; showConnect(): void }, now: () => number = Date.now): (details: { reason: string }) => void {
  let last: { at: number; did: "reload" | "connect" } | null = null;
  return ({ reason }) => {
    if (reason === "clean-exit") return;
    const at = now();
    const did = last === null || at - last.at >= RELOAD_GAP_MS ? "reload" : last.did === "reload" ? "connect" : null;
    if (did === null) return;
    last = { at, did };
    if (did === "reload") page.reload();
    else page.showConnect();
  };
}

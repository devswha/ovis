import { useEffect, useRef } from "react";

/**
 * Shows the tab the selected pane's agent just opened in the right panel's place, as T3 Code's browser panel shows the
 * page its agent opens: an agent with no Ovis tools (one typed in a terminal, `ovis browser`) left the person a small
 * card to find. `tabs` is one browser's list (the desktop app's own, or the selected PC's server browser), `pane` the
 * selected pane on that browser's PC, `room` whether that place shows only the cards now. A tab is shown once, when it
 * first appears there: the tabs listed when the list first comes, another pane's, and one that came while a file, a
 * web page or another tab was in that place stay cards.
 */
export function useAgentTabReveal<Id>(tabs: readonly { readonly id: Id; readonly owner: string | null }[] | null, pane: string | null, room: boolean, show: (id: Id) => void): void {
  const seen = useRef<Set<Id> | null>(null);
  const latest = useRef(show);
  latest.current = show;
  useEffect(() => {
    if (tabs === null) { seen.current = null; return; }
    const before = seen.current;
    seen.current = new Set(tabs.map((tab) => tab.id));
    if (before === null || !room || pane === null) return;
    const opened = tabs.filter((tab) => tab.owner === pane && !before.has(tab.id)).at(-1);
    if (opened !== undefined) latest.current(opened.id);
  }, [tabs, pane, room]);
}

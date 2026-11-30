import { GitFork } from "lucide-react";

import type { Translate } from "../../lib/i18n.ts";

/** Settings → Fork, last before About (SettingsDialog.tsx lists it, paletteSettings.ts finds it). */
export const FORK_PAGE = { id: "fork", icon: GitFork } as const;
export const forkPageLabel = (t: Translate): string => t("Fork|settings");
export const forkPageNote = (t: Translate): string => t("What this fork adds to Ovis. Each choice is this device's own unless it says otherwise.");


/** Settings → Fork's tabs, one per group, by its section (SettingsRows.tsx) */
export const FORK_TABS = ["fork-places", "fork-chat", "fork-agents", "fork-look"] as const;
export type ForkTab = (typeof FORK_TABS)[number];

let shownTab: ForkTab = "fork-places";
let showTab: ((tab: ForkTab) => void) | null = null;

/** the tab the Fork page opens on: the last one picked while the app runs */
export const forkTab = (): ForkTab => shownTab;

/** the Fork page, while it shows, switches its tab here */
export function onForkTab(show: ((tab: ForkTab) => void) | null): void { showTab = show; }

export function pickForkTab(tab: ForkTab): void {
  shownTab = tab;
  showTab?.(tab);
}

/** a search or a link that lands on a Fork group opens its tab first, so the dialog finds the group (SettingsDialog.tsx) */
export function revealForkSection(section: string): void {
  const tab = FORK_TABS.find((candidate) => candidate === section);
  if (tab !== undefined) pickForkTab(tab);
}

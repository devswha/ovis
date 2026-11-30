import { GitFork, Smile } from "lucide-react";

import type { Translate } from "../../lib/i18n.ts";

/** Settings → Fork, last before About (SettingsDialog.tsx lists it, paletteSettings.ts finds it). */
export const FORK_PAGE = { id: "fork", icon: GitFork } as const;
export const forkPageLabel = (t: Translate): string => t("Fork|settings");
export const forkPageNote = (t: Translate): string => t("What this fork adds to Ovis. Each choice is this device's own unless it says otherwise.");

/** Settings → Friends, before Fork: the agent friends, or Pixel HQ's office in their place (FriendsPage.tsx). */
export const FRIENDS_PAGE = { id: "friends", icon: Smile } as const;
export const friendsPageLabel = (t: Translate): string => t("Friends|fork");
export const friendsPageNote = (t: Translate): string => t("Who sits with your agents in the sidebar: a friend for each, or a pixel office with a desk for each. Only on this device.");

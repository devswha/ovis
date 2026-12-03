import { isPiVoice, type PiVoice } from "../../../shared/pi-voice.ts";
import { RECEIPT_RESUME_ID } from "../../../shared/receipt-resume.ts";
import { SPEECH_DEFAULT_VOICE, SPEECH_VOICES, type SpeechVoice } from "../../../shared/speech.ts";

import { KEY_BAR_FULL_ITEMS, type KeyBarItem } from "../../lib/keyBar.ts";
import { RECEIPT_RESUME_STORAGE_KEY } from "../../lib/receiptResume.ts";

/** How the wide app moves between its places: upstream's inbox rail and sidebar row, or the rail in both. */
export const NAVIGATIONS = ["upstream", "rail"] as const;
export type Navigation = typeof NAVIGATIONS[number];

/**
 * How agents are drawn: upstream's list with each agent's harness mark, the list with friend faces
 * (src/fork/friends/), or Pixel HQ's pixel office (src/fork/office/) with the harness pets elsewhere.
 */
export const AGENTS_VIEWS = ["default", "friends", "office"] as const;
export type AgentsView = typeof AGENTS_VIEWS[number];

const legacyKeyBarItems: KeyBarItem[] = KEY_BAR_FULL_ITEMS.filter((item) => item.type === "key" || item.type === "modifier").flatMap((item): KeyBarItem[] =>
  item.type === "modifier" && item.modifier === "shift" ? [item, { type: "modifier", modifier: "super" }] : [item]);

/** Fork choices. New devices keep upstream's behavior. */
export interface ForkSettings {
  followOmarchy: boolean;
  speechVoice: SpeechVoice;
  liveVoice: PiVoice | "pi";
  squareCorners: boolean;
  moreViewToggle: boolean;
  friendBadge: boolean;
  foldSubAgents: boolean;
  hideBrand: boolean;
  chatMotion: boolean;
  typedImageChips: boolean;
  piLiveVoice: boolean;
  computerView: boolean;
  pullRequests: boolean;
  navigation: Navigation;
  readAloud: boolean;
  /** The agents (sidebarPinKey) that read their new replies aloud on this device (voice/speakReplies.tsx). */
  speakingAgents: string[];
  /** Every agent reads its new replies aloud on this device, but `mutedAgents` (the office's speaker button). */
  speakEveryone: boolean;
  mutedAgents: string[];
  muteSubAgents: boolean;
  notes: boolean;
  agentsView: AgentsView;
  officeThisWorkspace: boolean;
  officeFullHeight: boolean;
}

export const FORK_DEFAULTS: ForkSettings = {
  followOmarchy: false,
  speechVoice: SPEECH_DEFAULT_VOICE, liveVoice: "pi",
  squareCorners: false, moreViewToggle: false, friendBadge: false,
  foldSubAgents: false, hideBrand: false,
  chatMotion: false, typedImageChips: false, piLiveVoice: false,
  computerView: false, pullRequests: false, navigation: "upstream", readAloud: false, speakingAgents: [],
  speakEveryone: false, mutedAgents: [],
  muteSubAgents: true, notes: false, agentsView: "default", officeThisWorkspace: false, officeFullHeight: false,
};

export const FORK_SCOPE = {
  ...(Object.fromEntries(Object.keys(FORK_DEFAULTS).map((key) => [key, "device"])) as Record<keyof ForkSettings, "device">),
  // the server's push alerts read it too (shared/fork/alerts.ts)
  muteSubAgents: "shared",
} as const;

export function sanitizeForkSettings(record: Record<string, unknown>): ForkSettings {
  const settings = { ...FORK_DEFAULTS };
  for (const key of Object.keys(FORK_DEFAULTS) as (keyof ForkSettings)[]) {
    if (key === "speechVoice" || key === "liveVoice" || key === "navigation" || key === "agentsView" || key === "speakingAgents" || key === "mutedAgents") continue;
    settings[key] = typeof record[key] === "boolean" ? record[key] : FORK_DEFAULTS[key];
  }
  const keys = (list: unknown): string[] => Array.isArray(list) ? [...new Set(list.filter((key): key is string => typeof key === "string" && key.length > 0))] : [];
  settings.speakingAgents = keys(record["speakingAgents"]);
  settings.mutedAgents = keys(record["mutedAgents"]);
  settings.speechVoice = SPEECH_VOICES.find((voice) => voice === record["speechVoice"]) ?? FORK_DEFAULTS.speechVoice;
  settings.liveVoice = isPiVoice(record["liveVoice"]) ? record["liveVoice"] : FORK_DEFAULTS.liveVoice;
  settings.navigation = NAVIGATIONS.find((navigation) => navigation === withNavigation(record)["navigation"]) ?? FORK_DEFAULTS.navigation;
  settings.agentsView = AGENTS_VIEWS.find((view) => view === withAgentsView(record)["agentsView"]) ?? FORK_DEFAULTS.agentsView;
  return settings;
}

/** Agent friends was a switch beside a List | Pixel office choice: off is Default, on is Friends, the office stays. */
function withAgentsView(record: Record<string, unknown>): Record<string, unknown> {
  if (AGENTS_VIEWS.some((view) => view === record["agentsView"]) || (typeof record["agentFriends"] !== "boolean" && record["agentsView"] !== "list")) return record;
  return { ...record, agentsView: record["agentFriends"] === true ? "friends" : "default" };
}

export function fullHeightOffice(settings: Pick<ForkSettings, "agentsView" | "officeFullHeight">): boolean {
  return settings.agentsView === "office" && settings.officeFullHeight;
}

/** Whether an agent's friend face stands for it: only with Friends chosen. */
export const friendFaces = (settings: Pick<ForkSettings, "agentsView">): boolean => settings.agentsView === "friends";

/** Inbox footer was a switch before Navigation, and Footer a Navigation choice until it was dropped: both are the rail now. */
function withNavigation(record: Record<string, unknown>): Record<string, unknown> {
  if (record["navigation"] === "footer") return { ...record, navigation: "rail" };
  if (Object.hasOwn(record, "navigation") || typeof record["inboxFooter"] !== "boolean") return record;
  const { inboxFooter, ...rest } = record;
  return { ...rest, navigation: inboxFooter ? "rail" : "upstream" };
}

/** Only fork releases wrote these fields. Do not mistake an upstream record for a fork install. */
export function migrateForkSettings(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null) return raw;
  const record = raw as Record<string, unknown>;
  if (!["contextCircle", "speechVoice", "liveVoice", "followOmarchy", "enterKey"].some((key) => Object.hasOwn(record, key))) return raw;
  const keyBarDefaults = Object.hasOwn(record, "keyBarItems") || Object.hasOwn(record, "keyBarExtras")
    ? {} : { keyBarItems: legacyKeyBarItems };
  // Once a new setting is explicit it always wins, including false and a reset to upstream defaults.
  return { ...keyBarDefaults, squareCorners: true, moreViewToggle: true,
    agentFriends: true, friendBadge: true, foldSubAgents: true, hideBrand: true, chatMotion: true, typedImageChips: true,
    piLiveVoice: true, computerView: true, pullRequests: true, navigation: "rail", readAloud: true, notes: true, ...withNavigation(record) };
}

/** Kept apart from the main record: an older upstream tab must not erase fork choices on save. */
const STORAGE_KEY = "ovis:fork-settings";
export function loadForkSettings(fallback: ForkSettings): ForkSettings {
  try {
    const storage = window.localStorage;
    const stored = storage.getItem(STORAGE_KEY);
    if (stored !== null) {
      const raw: unknown = JSON.parse(stored);
      return typeof raw === "object" && raw !== null ? sanitizeForkSettings({ ...fallback, typedImageChips: true, ...withAgentsView(withNavigation(raw as Record<string, unknown>)) }) : fallback;
    }
    // A previously connected browser already has a receipt ID, even if it never saved settings.
    // Record the choice before a new browser connects and generates its own ID.
    const typedImageChips = fallback.typedImageChips || RECEIPT_RESUME_ID.test(storage.getItem(RECEIPT_RESUME_STORAGE_KEY) ?? "");
    try { storage.setItem(STORAGE_KEY, JSON.stringify({ typedImageChips })); } catch { /* use the choice for this page */ }
    return { ...fallback, typedImageChips };
  } catch { return fallback; }
}

export function saveForkSettings(settings: ForkSettings): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeForkSettings({ ...settings })));
}

/** Attributes own all fork CSS; switching a feature off removes its styling immediately. */
export function applyForkSettings(settings: ForkSettings, root: HTMLElement): void {
  for (const key of Object.keys(FORK_DEFAULTS) as (keyof ForkSettings)[]) {
    if (typeof settings[key] === "boolean" || key === "navigation" || key === "agentsView") root.dataset[`fork${key.charAt(0).toUpperCase()}${key.slice(1)}`] = String(settings[key]);
  }
}

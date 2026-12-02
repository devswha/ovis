import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { migrateKeyBarItems } from "../../lib/keyBar.ts";
import { DEFAULT_SETTINGS, loadSettings, PHONE_TABS_STORAGE_KEY, sanitizeSettings, saveSettings } from "../../lib/settings.ts";

/** Defaults change only for new devices; existing fork installations keep their choices. */
describe("fork settings compatibility", () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
  let records: Map<string, string>;
  beforeEach(() => {
    records = new Map();
    Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: {
      getItem: (key: string) => records.get(key) ?? null,
      setItem: (key: string, value: string) => records.set(key, value),
      removeItem: (key: string) => records.delete(key),
    } } });
  });
  afterEach(() => {
    if (descriptor) Object.defineProperty(globalThis, "window", descriptor);
    else Reflect.deleteProperty(globalThis, "window");
  });

  it("uses upstream behavior on a new device", () => {
    expect(DEFAULT_SETTINGS.phoneTabs).toBe("row");
    expect(loadSettings().keyBarItems).not.toContainEqual({ type: "modifier", modifier: "super" });
    expect(loadSettings()).toMatchObject({ phoneTabs: "row",
      squareCorners: false, moreViewToggle: false, agentsView: "default", friendBadge: false, foldSubAgents: false, hideBrand: false,
      chatMotion: false, piLiveVoice: false,
      computerView: false, pullRequests: false, readAloud: false });
  });

  it("preserves implicit fork defaults without changing storage while loading", () => {
    const raw = JSON.stringify({ contextCircle: true, speechVoice: "george" });
    records.set("ovis:settings", raw);
    expect(loadSettings()).toMatchObject({ phoneTabs: "row",
      squareCorners: true, moreViewToggle: true, agentsView: "friends", friendBadge: true, foldSubAgents: true, hideBrand: true,
      chatMotion: true, piLiveVoice: true,
      computerView: true, pullRequests: true, readAloud: true });
    expect(loadSettings().keyBarItems).toContainEqual({ type: "modifier", modifier: "super" });
    expect(records.get("ovis:settings")).toBe(raw);
    expect(records.size).toBe(1);
  });

  it("gives a migrated device upstream's phone tabs and keeps one it chose", () => {
    records.set("ovis:settings", JSON.stringify({ speechVoice: "george" }));
    expect(loadSettings()).toMatchObject({ phoneTabs: "row", squareCorners: true });
    records.set("ovis:settings", JSON.stringify({ speechVoice: "george", phoneTabs: "header" }));
    expect(loadSettings().phoneTabs).toBe("header");
    records.set("ovis:settings", JSON.stringify({ speechVoice: "george" }));
    records.set(PHONE_TABS_STORAGE_KEY, JSON.stringify("header"));
    expect(loadSettings().phoneTabs).toBe("header");
  });

  it("keeps a stored Pocket TTS voice and replaces a retired Kokoro id with the default", () => {
    records.set("ovis:settings", JSON.stringify({ speechVoice: "george" }));
    expect(loadSettings().speechVoice).toBe("george");
    records.set("ovis:settings", JSON.stringify({ speechVoice: "af_bella" }));
    expect(loadSettings().speechVoice).toBe("alba");
  });

  it.each([{ extras: ["home-end"] }, { extras: [] }] as const)("preserves an extras-only fork key bar: %j", ({ extras }) => {
    records.set("ovis:settings", JSON.stringify({ contextCircle: true, keyBarExtras: extras }));
    expect(loadSettings().keyBarItems).toEqual([
      { type: "control", control: "direct" },
      { type: "control", control: "paste" },
      { type: "control", control: "attach" },
      ...migrateKeyBarItems(extras),
    ]);
  });

  it("carries the Inbox footer switch and the removed Footer over to Navigation's Rail", () => {
    expect(loadSettings().navigation).toBe("upstream");
    records.set("ovis:settings", JSON.stringify({ speechVoice: "george" }));
    expect(loadSettings().navigation).toBe("rail");
    records.set("ovis:fork-settings", JSON.stringify({ navigation: "footer" }));
    expect(loadSettings().navigation).toBe("rail");
    records.set("ovis:fork-settings", JSON.stringify({ inboxFooter: false }));
    expect(loadSettings().navigation).toBe("upstream");
    records.set("ovis:fork-settings", JSON.stringify({ inboxFooter: false, navigation: "rail" }));
    expect(loadSettings().navigation).toBe("rail");
    records.delete("ovis:fork-settings");
    records.set("ovis:settings", JSON.stringify({ language: "en", inboxFooter: true }));
    expect(loadSettings().navigation).toBe("rail");
    records.set("ovis:settings", JSON.stringify({ language: "en", navigation: "footer" }));
    expect(loadSettings().navigation).toBe("rail");
  });

  it("ignores a saved Pi model picker, Composer extras or Context circle choice and keeps the rest", () => {
    records.set("ovis:settings", JSON.stringify({ language: "en", contextCircle: false, chatMotion: true, piModelPicker: true, composerExtras: true }));
    records.set("ovis:fork-settings", JSON.stringify({ piModelPicker: true, composerExtras: false, readAloud: true }));
    const settings = loadSettings();
    expect(settings).toMatchObject({ chatMotion: true, readAloud: true });
    expect(Object.hasOwn(settings, "contextCircle")).toBe(false);
    expect(Object.hasOwn(settings, "piModelPicker")).toBe(false);
    expect(Object.hasOwn(settings, "composerExtras")).toBe(false);
  });

  it("turns the Agent friends switch into the Default | Friends | Pixel office choice, and keeps that choice", () => {
    records.set("ovis:settings", JSON.stringify({ contextCircle: true, agentFriends: false }));
    expect(loadSettings()).toMatchObject({ agentsView: "default", officeThisWorkspace: false });
    records.set("ovis:settings", JSON.stringify({ contextCircle: true, agentFriends: true }));
    expect(loadSettings()).toMatchObject({ agentsView: "friends" });
    records.set("ovis:fork-settings", JSON.stringify({ agentFriends: false, agentsView: "list" }));
    expect(loadSettings().agentsView).toBe("default");
    records.set("ovis:fork-settings", JSON.stringify({ agentFriends: true, agentsView: "list" }));
    expect(loadSettings().agentsView).toBe("friends");
    records.set("ovis:fork-settings", JSON.stringify({ agentFriends: false, agentsView: "office", officeThisWorkspace: true }));
    expect(loadSettings()).toMatchObject({ agentsView: "office", officeThisWorkspace: true });
    const settings = loadSettings();
    expect(saveSettings({ ...settings, agentsView: "friends" })).toBe(true);
    expect(loadSettings().agentsView).toBe("friends");
    expect(loadSettings()).not.toHaveProperty("agentFriends");
    expect(sanitizeSettings({ agentsView: "floor", officeThisWorkspace: "yes" })).toMatchObject({ agentsView: "default", officeThisWorkspace: false });
  });

  it("keeps explicit choices through saving, reload and reset", () => {
    records.set("ovis:settings", JSON.stringify({ contextCircle: false, phoneTabs: "header", squareCorners: false, chatMotion: false }));
    records.set(PHONE_TABS_STORAGE_KEY, JSON.stringify("row"));
    const settings = loadSettings();
    expect(settings).toMatchObject({ phoneTabs: "row", chatMotion: false, squareCorners: false, moreViewToggle: true });
    expect(saveSettings(settings)).toBe(true);
    records.set("ovis:settings", JSON.stringify({ language: "en" }));
    expect(loadSettings()).toMatchObject({ chatMotion: false, moreViewToggle: true });
    expect(saveSettings(settings)).toBe(true);
    expect(loadSettings()).toEqual(settings);
    expect(saveSettings(DEFAULT_SETTINGS)).toBe(true);
    expect(loadSettings()).toMatchObject({ phoneTabs: "row", chatMotion: false, squareCorners: false, moreViewToggle: false });
  });

  it("starts every agent silent and keeps the agents chosen to speak their replies, once each", () => {
    expect(loadSettings().speakingAgents).toEqual([]);
    records.set("ovis:fork-settings", JSON.stringify({ speakingAgents: ["pc:a", "pc:a", 3, "", "pc:b"] }));
    expect(loadSettings().speakingAgents).toEqual(["pc:a", "pc:b"]);
    expect(sanitizeSettings({ speakingAgents: "pc:a" }).speakingAgents).toEqual([]);
  });

  it("keeps Speak everyone, its muted agents apart from the agents switched on, all off at first", () => {
    expect(loadSettings()).toMatchObject({ speakEveryone: false, mutedAgents: [] });
    records.set("ovis:fork-settings", JSON.stringify({ speakEveryone: true, speakingAgents: ["pc:a"], mutedAgents: ["pc:b", "pc:b", 3] }));
    expect(loadSettings()).toMatchObject({ speakEveryone: true, speakingAgents: ["pc:a"], mutedAgents: ["pc:b"] });
    expect(sanitizeSettings({ speakEveryone: "yes", mutedAgents: "pc:b" })).toMatchObject({ speakEveryone: false, mutedAgents: [] });
  });

  it("does not apply the migration to an upstream record or accept malformed switches", () => {
    records.set("ovis:settings", JSON.stringify({ theme: "dark", phoneTabs: "row" }));
    expect(loadSettings()).toMatchObject({ phoneTabs: "row", squareCorners: false });
    expect(sanitizeSettings({ squareCorners: "true", piLiveVoice: 1 })).toMatchObject({ squareCorners: false, piLiveVoice: false });
  });
});

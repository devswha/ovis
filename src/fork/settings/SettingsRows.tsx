import type { Machine } from "../../../shared/machines.ts";
import { isPiVoice, PI_VOICES } from "../../../shared/pi-voice.ts";
import { SPEECH_VOICES, type SpeechVoice } from "../../../shared/speech.ts";
import { useContext, useEffect, useState } from "react";

import { useT } from "../../lib/i18n.ts";
import { useSettings } from "../../lib/settings.ts";
import { AudioLines, BadgeCheck, BellOff, Building2, CircleGauge, Cpu, GitPullRequest, ListCollapse, ListTree, Monitor, Notebook, PanelLeft, PanelTopClose, Smile, Sparkles, Square, SquareTerminal, Volume2, type LucideIcon } from "lucide-react";
import { Segmented, SettingsGroup, SettingsQuery, SettingsRow, SettingsSelect, Toggle } from "../../components/SettingsControls.tsx";
import { AssistantSettings } from "../assistant/AssistantSettings.tsx";
import { RepoFriendsRows } from "../friends/RepoFriends.tsx";
import { AGENTS_VIEWS, NAVIGATIONS, type ForkSettings } from "./settings.ts";
import { FORK_TABS, forkPageLabel, forkPageNote, forkTab, onForkTab, pickForkTab, type ForkTab } from "./page.ts";

/** Settings → Fork: the rows only this fork has, by what they change, kept apart from SettingsDialog.tsx. */
export function ForkPage({ assistantMachines }: { assistantMachines?: readonly Machine[] }) {
  const { settings, update } = useSettings();
  const t = useT();
  const toggle = (key: ForkSwitch, label: string, icon: LucideIcon, description: string) => <SettingsRow icon={icon} label={label} description={description} reset={[key]}>
    <Toggle label={label} checked={settings[key]} onChange={(checked) => update({ [key]: checked })} />
  </SettingsRow>;
  // a search finds both Agents section tabs' rows, not only the picked one's, and every tab's groups
  const searching = useContext(SettingsQuery).length > 0;
  const friends = searching || settings.agentsView === "friends", office = searching || settings.agentsView === "office";
  // tabs as Memory's: one group at a time
  const [tab, setTab] = useState<ForkTab>(forkTab);
  useEffect(() => { onForkTab(setTab); return () => onForkTab(null); }, []);
  const shows = (group: ForkTab): boolean => searching || tab === group;
  const tabName = (group: ForkTab): string => t(group === "fork-places" ? "Places|fork" : group === "fork-chat" ? "Chat" : group === "fork-agents" ? "Agents" : "Look|fork");
  return <>
    {!searching && <div className="fork-settings-tabs">
      <p className="settings-hint">{forkPageNote(t)}</p>
      <Segmented label={forkPageLabel(t)} value={tab} onChange={pickForkTab} options={FORK_TABS.map((group) => ({ value: group, label: tabName(group) }))} />
    </div>}
    {shows("fork-places") && <SettingsGroup title={t("Places|fork")} section="fork-places">
      <SettingsRow icon={PanelLeft} label={t("Navigation|fork")} description={t("How a wide screen moves between the workspaces, the agent inbox, Pull requests and Notes: the rail in the inbox only, or the rail in both. A phone keeps the Default layout.")} wide reset={["navigation"]}>
        <Segmented label={t("Navigation|fork")} value={settings.navigation} onChange={(navigation) => update({ navigation })}
          options={NAVIGATIONS.map((navigation) => ({ value: navigation, label: t(navigation === "upstream" ? "Default|fork" : "Rail|fork") }))} />
      </SettingsRow>
      {toggle("pullRequests", t("Pull requests"), GitPullRequest, t("Your pull requests and the ones waiting for your review, from every GitHub account gh is signed in to on this PC."))}
      {toggle("notes", t("Notes"), Notebook, t("Markdown notes in ~/Notes on this PC, for you and your agents."))}
    </SettingsGroup>}
    {shows("fork-chat") && <SettingsGroup title={t("Chat")} section="fork-chat">
      {toggle("chatMotion", t("Animated replies"), Sparkles, t("A reply's new words fade in as the agent writes them."))}
      <SettingsRow icon={ListCollapse} label={t("Open work while the agent runs")} description={t("Off, a running turn shows only its Working… row until tapped")} reset={["openLiveWork"]}>
        <Toggle label={t("Open work while the agent runs")} checked={settings.openLiveWork} onChange={(openLiveWork) => update({ openLiveWork })} />
      </SettingsRow>
      {toggle("readAloud", t("Read aloud"), Volume2, t("A speaker button under a reply reads it aloud."))}
      {settings.readAloud && <ReadAloudVoiceRow />}
      {toggle("piModelPicker", t("Pi model picker"), Cpu, t("A menu in a Pi pane's message box that switches its model."))}
      {toggle("contextCircle", t("Context circle"), CircleGauge, t("A ring beside the model shows how full its context is. Tap it for the numbers."))}
      {toggle("piLiveVoice", t("Pi live voice"), AudioLines, t("A call button in a Pi pane, to talk with it live."))}
      {settings.piLiveVoice && <LiveVoiceRow />}
      {assistantMachines && <AssistantSettings machines={assistantMachines} />}
    </SettingsGroup>}
    {shows("fork-agents") && <SettingsGroup title={t("Agents")} section="fork-agents">
      <SettingsRow icon={Smile} label={t("Agents section|fork")} description={t("How your agents are drawn: with their harness marks, with a friend's face and name, or at their desks in a pixel office, with their pets in the lists and tabs.")} wide reset={["agentsView"]}
        keywords={[t("Default|fork"), t("Friends|fork"), t("Pixel office"), t("Agent friends")].join(" ")}>
        <Segmented label={t("Agents section|fork")} value={settings.agentsView} onChange={(agentsView) => update({ agentsView })}
          options={AGENTS_VIEWS.map((view) => ({ value: view, label: t(view === "default" ? "Default|fork" : view === "friends" ? "Friends|fork" : "Pixel office") }))} />
      </SettingsRow>
      {friends && toggle("friendBadge", t("Harness badge"), BadgeCheck, t("Each friend wears its agent's harness logo on its corner."))}
      {friends && <RepoFriendsRows />}
      {office && toggle("officeFullHeight", t("Full height"), PanelLeft, t("Fill the sidebar with the Pixel office."))}
      {office && !settings.officeFullHeight && toggle("officeThisWorkspace", t("Only this workspace"), Building2, t("The office shows only the selected workspace's agents. Off, choose a workspace or all workspaces from the office sign."))}
      {toggle("foldSubAgents", t("Fold sub-agents"), ListTree, t("Sub-agents fold under the agent that started them in the tabs, sidebar and inbox, and show only their title."))}
      {toggle("muteSubAgents", t("Mute sub-agents"), BellOff, t("Sub-agents send no alerts; the agent that started them still does. On every device."))}
    </SettingsGroup>}
    {shows("fork-look") && <SettingsGroup title={t("Look|fork")} section="fork-look">
      {toggle("squareCorners", t("Square corners"), Square, t("Buttons, cards and panels with square corners."))}
      {toggle("moreViewToggle", t("View toggle in More"), SquareTerminal, t("Chat and terminal switch from the More menu, not from a button in the header."))}
      {toggle("hideBrand", t("Hide logo"), PanelTopClose, t("The Ovis logo leaves the sidebar and the inbox header; the inbox has a back arrow instead."))}
      {toggle("computerView", t("Computer view"), Monitor, t("A PC's desktop in Ovis, opened from its screen button in the sidebar."))}
    </SettingsGroup>}
  </>;
}

type ForkSwitch = { [K in keyof ForkSettings]: ForkSettings[K] extends boolean ? K : never }[keyof ForkSettings];

/**
 * Settings → Appearance → Follow Omarchy: offered on a device whose theme-set hook sent its Omarchy
 * theme (lib/omarchyTheme.ts), and kept while it is on, so it can be turned off again.
 */
export function OmarchyRow() {
  const { settings, omarchyTheme, update } = useSettings();
  const t = useT();
  if (omarchyTheme === null && !settings.followOmarchy) return null;
  // as `omarchy theme current` names it: "catppuccin-latte" is Catppuccin Latte
  const name = omarchyTheme?.name.replace(/(^|-)([a-z])/g, (_, dash: string, letter: string) => `${dash}${letter.toUpperCase()}`).replace(/-/g, " ") ?? "";
  const description = omarchyTheme === null
    ? t("This device has not sent its Omarchy theme. Its theme-set hook (scripts/omarchy-theme-hook.sh) sends it whenever the theme changes.")
    : t("Draws this device in its Omarchy theme, {name}, and changes with it. Only on this device: the themes above stay for the others.", { name });
  return (
    <SettingsRow label={t("Follow Omarchy")} description={description}>
      <Toggle label={t("Follow Omarchy")} checked={settings.followOmarchy} onChange={(followOmarchy) => update({ followOmarchy })} />
    </SettingsRow>
  );
}

function ReadAloudVoiceRow() {
  const { settings, update } = useSettings();
  const t = useT();
  return (
    <SettingsRow label={t("Voice")} description={t("The speaker button under a reply reads it on this device. Pocket TTS speaks on the server, free and offline; the first time it takes a few minutes to set up.")} htmlFor="settings-speech-voice">
      <SettingsSelect id="settings-speech-voice" value={settings.speechVoice} onChange={(event) => update({ speechVoice: event.target.value as SpeechVoice })}>
        {SPEECH_VOICES.map((voice) => <option key={voice} value={voice}>{voice.split("_").map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`).join(" ")}</option>)}
      </SettingsSelect>
    </SettingsRow>
  );
}

function LiveVoiceRow() {
  const { settings, update } = useSettings();
  const t = useT();
  return (
    <SettingsRow label={t("Voice")} description={t("The voice of a live call with a Pi pane, from the next call on. Same as Pi uses the voice set in Pi's /openai-settings.")} htmlFor="settings-live-voice">
      <SettingsSelect id="settings-live-voice" value={settings.liveVoice} onChange={(event) => update({ liveVoice: isPiVoice(event.target.value) ? event.target.value : "pi" })}>
        <option value="pi">{t("Same as Pi")}</option>
        {PI_VOICES.map((voice) => <option key={voice} value={voice}>{`${voice.charAt(0).toUpperCase()}${voice.slice(1)}`}</option>)}
      </SettingsSelect>
    </SettingsRow>
  );
}

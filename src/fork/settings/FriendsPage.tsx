import { useContext } from "react";
import { BadgeCheck, Building2, Smile, type LucideIcon } from "lucide-react";

import { Segmented, SettingsGroup, SettingsQuery, SettingsRow, Toggle } from "../../components/SettingsControls.tsx";
import { useT } from "../../lib/i18n.ts";
import { useSettings } from "../../lib/settings.ts";
import { RepoFriendsRows } from "../friends/RepoFriends.tsx";
import { AGENTS_VIEWS } from "./settings.ts";

/** Settings → Friends: how the sidebar's Agents section draws its agents, as friends in its list or as Pixel HQ's office. */
export function FriendsPage() {
  const { settings, update } = useSettings();
  const t = useT();
  const toggle = (key: "agentFriends" | "friendBadge" | "officeThisWorkspace", label: string, icon: LucideIcon, description: string) => <SettingsRow icon={icon} label={label} description={description} reset={[key]}>
    <Toggle label={label} checked={settings[key]} onChange={(checked) => update({ [key]: checked })} />
  </SettingsRow>;
  // a search finds both tabs' rows, not only the picked one's
  const searching = useContext(SettingsQuery).length > 0;
  return <>
    <SettingsGroup section="friends-view">
      <SettingsRow label={t("Agents section|fork")} description={t("How the sidebar's Agents section draws your agents: in its list with their friends, or at their desks in a pixel office.")} wide reset={["agentsView"]}>
        <Segmented label={t("Agents section|fork")} value={settings.agentsView} onChange={(agentsView) => update({ agentsView })}
          options={AGENTS_VIEWS.map((view) => ({ value: view, label: t(view === "list" ? "Friends|fork" : "Pixel office") }))} />
      </SettingsRow>
    </SettingsGroup>
    {(searching || settings.agentsView === "list") && <SettingsGroup title={t("Friends|fork")} section="friends-list">
      {toggle("agentFriends", t("Agent friends"), Smile, t("Each agent has a friend's face and name in the lists and its alerts."))}
      {toggle("friendBadge", t("Harness badge"), BadgeCheck, t("Each friend wears its agent's harness logo on its corner."))}
      {settings.agentFriends && <RepoFriendsRows />}
    </SettingsGroup>}
    {(searching || settings.agentsView === "office") && <SettingsGroup title={t("Pixel office")} section="friends-office">
      {toggle("officeThisWorkspace", t("Only this workspace"), Building2, t("The office shows only the selected workspace's agents. Off, it shows every agent the Agents section shows."))}
    </SettingsGroup>}
  </>;
}

import { ShieldOff } from "lucide-react";

import { useT } from "../lib/i18n.ts";
import { useSettings } from "../lib/settings.ts";
import { useMachineId } from "../lib/machineContext.tsx";
import { CLAUDE_EFFORTS, CODEX_EFFORTS } from "../lib/agentLaunchMode.ts";
import { ClaudePermissionRow, CodexPermissionRow, LaunchDefaultRows, PiApprovalsRow } from "./AgentsSettings.tsx";
import { SettingsBare, SettingsGroup, SettingsRow } from "./SettingsControls.tsx";

/**
 * Settings → Permissions: one row per agent with the modes its launch really takes (Claude Code's --permission-mode,
 * Codex's sandbox and approvals, pi's ask before shell commands), and one action that sets them all to skip asking.
 * Ovis adds launch flags only; the agents' own config files are never written.
 */
export function PermissionsPage({ watching }: { watching: boolean }) {
  const t = useT();
  const { update } = useSettings();
  const local = useMachineId() === "local";
  return (
    <SettingsBare.Provider value="rows">
      {!watching && <SettingsGroup section="skip-all">
        <SettingsRow icon={ShieldOff} label={t("Skip confirmations for every agent")}>
          <button type="button" className="btn" onClick={() => update({ claudeLaunchMode: "bypassPermissions", codexLaunchMode: "fullAccess", ...(local ? { piApprovals: false } : {}) })}>{t("Apply")}</button>
        </SettingsRow>
      </SettingsGroup>}
      <SettingsGroup section="agent-permissions">
        <ClaudePermissionRow name="Claude Code" />
        <CodexPermissionRow name="Codex" />
        <PiApprovalsRow name={`pi · ${t("Ask before shell commands")}`} />
      </SettingsGroup>
    </SettingsBare.Provider>
  );
}

/** Settings → Models: the model and effort a new agent starts with, for each agent that takes them on its command line */
export function ModelsPage() {
  const { settings, update } = useSettings();
  return (
    <SettingsBare.Provider value="rows">
      <SettingsGroup title="Claude Code" section="agent-claude">
        <LaunchDefaultRows agent="claude" model={settings.claudeLaunchModel} effort={settings.claudeLaunchEffort} efforts={CLAUDE_EFFORTS}
          onModel={(claudeLaunchModel) => update({ claudeLaunchModel })} onEffort={(effort) => update({ claudeLaunchEffort: CLAUDE_EFFORTS.find((level) => level === effort) ?? "" })} />
      </SettingsGroup>
      <SettingsGroup title="Codex" section="agent-codex">
        <LaunchDefaultRows agent="codex" model={settings.codexLaunchModel} effort={settings.codexLaunchEffort} efforts={CODEX_EFFORTS}
          onModel={(codexLaunchModel) => update({ codexLaunchModel })} onEffort={(effort) => update({ codexLaunchEffort: CODEX_EFFORTS.find((level) => level === effort) ?? "" })} />
      </SettingsGroup>
    </SettingsBare.Provider>
  );
}

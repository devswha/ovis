import { useEffect, useState, type ReactNode } from "react";
import { ShieldOff } from "lucide-react";

import { useT } from "../lib/i18n.ts";
import { useSettings } from "../lib/settings.ts";
import { useMachineId } from "../lib/machineContext.tsx";
import { fetchAgentCatalog } from "../lib/api.ts";
import { CLAUDE_EFFORTS, CODEX_EFFORTS } from "../lib/agentLaunchMode.ts";
import type { AgentCatalogRow } from "../../shared/agent-catalog.ts";
import { AgentMark } from "./AgentMark.tsx";
import { ClaudePermissionRow, CodexPermissionRow, LaunchDefaultRows, PiApprovalsRow } from "./AgentsSettings.tsx";
import { SettingsBare, SettingsGroup, SettingsRow, SettingsSelect, Toggle } from "./SettingsControls.tsx";

/**
 * What each agent's own command line takes for its permissions, read from its `--help` in an isolated HOME on
 * 2026-11-29 (the versions in parentheses) or, for an agent not installed there, from Ovis's own launch code. Ovis
 * keeps none of these yet: their rows are the demo's, marked so. `modes`: a choice of values; `switch`: one flag.
 */
type LaunchPermission =
  | { kind: "modes"; flag: string; modes: readonly string[]; skip: string }
  | { kind: "switch"; flag: string };
const LAUNCH_PERMISSIONS: Readonly<Record<string, LaunchPermission>> = {
  copilot: { kind: "switch", flag: "--allow-all" }, // 1.0.109
  opencode: { kind: "switch", flag: "--auto" }, // 2.2.2
  devin: { kind: "modes", flag: "--permission-mode", modes: ["auto", "accept-edits", "smart", "dangerous"], skip: "dangerous" }, // 3000.12.43
  grok: { kind: "modes", flag: "--permission-mode", modes: ["default", "acceptEdits", "auto", "dontAsk", "bypassPermissions", "plan"], skip: "bypassPermissions" }, // 1.0.92
  agy: { kind: "modes", flag: "--mode", modes: ["accept-edits", "auto", "plan", "--dangerously-skip-permissions"], skip: "--dangerously-skip-permissions" }, // 1.5.20
  kiro: { kind: "switch", flag: "chat --trust-all-tools" }, // 3.6.2
  omp: { kind: "modes", flag: "--approval-mode", modes: ["always-ask", "always-ask-cached", "write", "yolo"], skip: "yolo" }, // 18.14.0
  omo: { kind: "modes", flag: "--permission-preset", modes: ["ask", "read-only", "auto", "accept-edits", "workspace", "full-access"], skip: "full-access" }, // 5.1.86
  cmd: { kind: "modes", flag: "--permission-mode", modes: ["default", "plan", "accept-edits", "dont-ask", "yolo"], skip: "yolo" }, // 1.88.2
  muse: { kind: "modes", flag: "--approval-mode", modes: ["untrusted", "on-request", "never"], skip: "never" }, // 1.4.25
  qwen: { kind: "modes", flag: "--approval-mode", modes: ["default"], skip: "default" }, // server/agent-tools/harnesses.ts
};
/** checked and found to take no permission flag */
const NO_FLAG = new Set(["gjc", "letta", "dsh-tui"]);
/** Ovis's own saved settings: Claude Code's mode, Codex's sandbox and approvals, pi's ask before shell commands */
const SAVED = new Set(["claude", "codex", "pi"]);

/**
 * Settings → Permissions: every agent Ovis supports, one row each with what its launch really takes, and one action
 * that sets them all to skip asking. Ovis adds launch flags only; the agents' own config files are never written.
 */
export function PermissionsPage({ watching }: { watching: boolean }) {
  const t = useT();
  const { update } = useSettings();
  const machineId = useMachineId();
  const local = machineId === "local";
  const [agents, setAgents] = useState<AgentCatalogRow[] | null>(null);
  // the demo's choices for the agents Ovis keeps nothing for yet: on this page only
  const [demo, setDemo] = useState<Readonly<Record<string, string>>>({});
  useEffect(() => {
    const abort = new AbortController();
    fetchAgentCatalog(machineId, abort.signal).then((answer) => setAgents(answer.agents.filter((agent) => agent.kind === "harness")), () => setAgents([]));
    return () => abort.abort();
  }, [machineId]);
  const mark = (id: string): ReactNode => <AgentMark agent={id} size={16} />;
  const demoMark = <span className="settings-condition">{t("Demo: not saved yet")}</span>;
  const skipAll = (): void => {
    update({ claudeLaunchMode: "bypassPermissions", codexLaunchMode: "fullAccess", ...(local ? { piApprovals: false } : {}) });
    setDemo(Object.fromEntries(Object.entries(LAUNCH_PERMISSIONS).map(([id, way]) => [id, way.kind === "switch" ? "on" : way.skip])));
  };
  const row = (agent: AgentCatalogRow): ReactNode => {
    const id = agent.id;
    if (id === "claude") return <ClaudePermissionRow key={id} name={agent.name} mark={mark(id)} />;
    if (id === "codex") return <CodexPermissionRow key={id} name={agent.name} mark={mark(id)} />;
    if (id === "pi") return <PiApprovalsRow key={id} name={`${agent.name} · ${t("Ask before shell commands")}`} mark={mark(id)} />;
    const way = LAUNCH_PERMISSIONS[id];
    if (way?.kind === "switch") return (
      <SettingsRow key={id} mark={mark(id)} label={agent.name} condition={demoMark} keywords={way.flag}>
        <Toggle label={`${agent.name} ${way.flag}`} checked={demo[id] === "on"} onChange={(on) => setDemo((now) => ({ ...now, [id]: on ? "on" : "" }))} />
      </SettingsRow>
    );
    if (way?.kind === "modes") return (
      <SettingsRow key={id} mark={mark(id)} label={agent.name} condition={demoMark} keywords={way.flag}>
        <SettingsSelect aria-label={`${agent.name} ${way.flag}`} value={demo[id] ?? ""} onChange={(event) => setDemo((now) => ({ ...now, [id]: event.target.value }))}>
          <option value="">{t("Agent default")}</option>
          {way.modes.map((value) => <option key={value} value={value}>{value}</option>)}
        </SettingsSelect>
      </SettingsRow>
    );
    return (
      <SettingsRow key={id} mark={mark(id)} label={agent.name}>
        <span className="settings-fact">{NO_FLAG.has(id) ? t("This agent's permissions can't be set by a launch option") : t("Not checked: not installed on this PC")}</span>
      </SettingsRow>
    );
  };
  const ordered = agents === null ? null : [...agents].sort((a, b) => rank(a.id) - rank(b.id));
  return (
    <SettingsBare.Provider value="rows">
      {!watching && <SettingsGroup section="skip-all">
        <SettingsRow icon={ShieldOff} label={t("Skip confirmations for every agent")}>
          <button type="button" className="btn" onClick={skipAll}>{t("Apply")}</button>
        </SettingsRow>
      </SettingsGroup>}
      <SettingsGroup section="agent-permissions">
        {ordered === null ? <p className="settings-item settings-hint" role="status">{t("Loading…")}</p> : ordered.filter((agent) => rank(agent.id) < 2).map(row)}
      </SettingsGroup>
      {ordered !== null && ordered.some((agent) => rank(agent.id) >= 2) && <SettingsGroup className="permissions-none" section="agent-permissions-none">
        {ordered.filter((agent) => rank(agent.id) >= 2).map(row)}
      </SettingsGroup>}
    </SettingsBare.Provider>
  );
}

/** Ovis's own settings first, then the agents with a flag, then those without */
function rank(id: string): number {
  return SAVED.has(id) ? 0 : LAUNCH_PERMISSIONS[id] !== undefined ? 1 : NO_FLAG.has(id) ? 2 : 3;
}

/** Settings → Models: the model and effort a new agent starts with, for each agent that takes them on its command line */
export function ModelsPage() {
  const { settings, update } = useSettings();
  return (
    <SettingsBare.Provider value="rows">
      <SettingsGroup title="Claude Code" titleMark={<AgentMark agent="claude" size={16} />} heading section="agent-claude">
        <LaunchDefaultRows agent="claude" model={settings.claudeLaunchModel} effort={settings.claudeLaunchEffort} efforts={CLAUDE_EFFORTS}
          onModel={(claudeLaunchModel) => update({ claudeLaunchModel })} onEffort={(effort) => update({ claudeLaunchEffort: CLAUDE_EFFORTS.find((level) => level === effort) ?? "" })} />
      </SettingsGroup>
      <SettingsGroup title="Codex" titleMark={<AgentMark agent="codex" size={16} />} heading section="agent-codex">
        <LaunchDefaultRows agent="codex" model={settings.codexLaunchModel} effort={settings.codexLaunchEffort} efforts={CODEX_EFFORTS}
          onModel={(codexLaunchModel) => update({ codexLaunchModel })} onEffort={(effort) => update({ codexLaunchEffort: CODEX_EFFORTS.find((level) => level === effort) ?? "" })} />
      </SettingsGroup>
    </SettingsBare.Provider>
  );
}

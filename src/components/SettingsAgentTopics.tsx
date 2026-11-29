import { useEffect, useState, type ReactNode } from "react";
import { ShieldOff } from "lucide-react";

import { useT } from "../lib/i18n.ts";
import { useSettings } from "../lib/settings.ts";
import { useMachineId } from "../lib/machineContext.tsx";
import { fetchAgentCatalog } from "../lib/api.ts";
import { AGENT_PERMISSIONS, CLAUDE_EFFORTS, CODEX_EFFORTS, PERMISSION_ON, skipPermission, withPermission } from "../lib/agentLaunchMode.ts";
import type { AgentCatalogRow } from "../../shared/agent-catalog.ts";
import { AgentMark } from "./AgentMark.tsx";
import { ClaudePermissionRow, CodexPermissionRow, LaunchDefaultRow, permissionOptions, PiApprovalsRow, PlanLimits } from "./AgentsSettings.tsx";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { formatResetIn, glanceWindow, meterText, PROVIDER_MARK, providerForAgent, useUsage, windowLabel, type ShownUsage } from "../lib/usage.ts";
import { PROVIDER_NAME } from "../lib/usage-provider-names.ts";
import { SettingsBare, SettingsGroup, SettingsRow, SettingsSelect, Toggle } from "./SettingsControls.tsx";

/** the coding agents Ovis supports, as this PC's catalog lists them (null until it answers) */
function useHarnesses(): { agents: AgentCatalogRow[] | null; failed: boolean; retry: () => void } {
  const machineId = useMachineId();
  const [agents, setAgents] = useState<AgentCatalogRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [reads, setReads] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setAgents(null);
    setFailed(false);
    fetchAgentCatalog(machineId, abort.signal).then(
      (answer) => setAgents(answer.agents.filter((agent) => agent.kind === "harness")),
      () => { if (!abort.signal.aborted) setFailed(true); },
    );
    return () => abort.abort();
  }, [machineId, reads]);
  return { agents, failed, retry: () => setReads((count) => count + 1) };
}

/** a catalog read that failed: said in place, with its retry */
function CatalogFailed({ retry }: { retry: () => void }) {
  const t = useT();
  return <p className="settings-item settings-hint" role="alert">{t("Could not read this PC's agents.")} <button type="button" className="btn btn-ghost" onClick={retry}>{t("Try again")}</button></p>;
}

/** checked and found to take no permission flag */
const NO_FLAG = new Set(["gjc", "letta", "dsh-tui", "prime-agent"]);
/** Ovis's own saved settings: Claude Code's mode, Codex's sandbox and approvals, pi's ask before shell commands */
const SAVED = new Set(["claude", "codex", "pi"]);
const OWN_NAMES: Readonly<Record<string, string>> = { claude: "Claude Code", codex: "Codex", pi: "pi" };

/**
 * Settings → Permissions: every agent Ovis supports, one row each with what its launch really takes, and one action
 * that sets them all to skip asking. Ovis adds launch flags only; the agents' own config files are never written.
 */
export function PermissionsPage({ watching }: { watching: boolean }) {
  const t = useT();
  const { settings, update } = useSettings();
  const local = useMachineId() === "local";
  const { agents, failed, retry } = useHarnesses();
  const [confirming, setConfirming] = useState(false);
  const mark = (id: string): ReactNode => <AgentMark agent={id} size={16} />;
  const choose = (id: string, value: string): void => update(withPermission(settings, id, value));
  const skipAll = (): void => update({
    claudeLaunchMode: "bypassPermissions",
    codexLaunchMode: "fullAccess",
    agentPermissions: Object.fromEntries(Object.entries(AGENT_PERMISSIONS).map(([id, permission]) => [id, skipPermission(permission)])),
    ...(local ? { piApprovals: false } : {}),
  });
  const row = (agent: AgentCatalogRow): ReactNode => {
    const id = agent.id;
    if (id === "claude") return <ClaudePermissionRow key={id} name={agent.name} mark={mark(id)} />;
    if (id === "codex") return <CodexPermissionRow key={id} name={agent.name} mark={mark(id)} />;
    if (id === "pi") return <PiApprovalsRow key={id} name={`${agent.name} · ${t("Run without asking")}`} mark={mark(id)} />;
    const permission = Object.hasOwn(AGENT_PERMISSIONS, id) ? AGENT_PERMISSIONS[id]! : null;
    const value = settings.agentPermissions[id] ?? "";
    const reset = { changed: value !== "", restore: () => choose(id, "") };
    if (permission?.kind === "switch") {
      const label = `${agent.name} · ${t("Run without asking")}`;
      return (
        <SettingsRow key={id} mark={mark(id)} label={label} keywords={permission.args.join(" ")} resetAlso={reset}>
          <Toggle label={label} checked={value === PERMISSION_ON} onChange={(on) => choose(id, on ? PERMISSION_ON : "")} />
        </SettingsRow>
      );
    }
    if (permission?.kind === "modes") return (
      <SettingsRow key={id} mark={mark(id)} label={agent.name} keywords={permission.flag} wide resetAlso={reset}>
        <SettingsSelect aria-label={`${agent.name} ${permission.flag}`} value={value} onChange={(event) => choose(id, event.target.value)}>
          {(permissionOptions(id, t) ?? []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </SettingsSelect>
      </SettingsRow>
    );
    return (
      <SettingsRow key={id} mark={mark(id)} label={agent.name} wide>
        <span className="settings-fact">{NO_FLAG.has(id) ? t("This agent's permissions can't be set by a launch option") : t("Not checked: not installed on this PC")}</span>
      </SettingsRow>
    );
  };
  // Ovis's own three are drawn whatever the catalog answers: a failed read must not hide what Ovis keeps
  const own: AgentCatalogRow[] = (["claude", "codex", "pi"] as const).map((id) => agents?.find((agent) => agent.id === id) ?? ({ id, name: OWN_NAMES[id] } as AgentCatalogRow));
  const ordered = agents === null ? own : [...own, ...agents.filter((agent) => !SAVED.has(agent.id))].sort((a, b) => rank(a.id) - rank(b.id));
  return (
    <SettingsBare.Provider value="rows">
      {/* the one action for every agent, small at the list's head: the riskiest choice is not the page's first control */}
      {!watching && <div className="agents-head" data-section="skip-all">
        <button type="button" className="btn btn-ghost" onClick={() => setConfirming(true)}><ShieldOff aria-hidden="true" />{t("Skip confirmations for every agent")}…</button>
      </div>}
      <SettingsGroup section="agent-permissions">
        {ordered.filter((agent) => rank(agent.id) < 2).map(row)}
        {failed ? <CatalogFailed retry={retry} /> : agents === null && <p className="settings-item settings-hint" role="status">{t("Loading…")}</p>}
      </SettingsGroup>
      {ordered.some((agent) => rank(agent.id) >= 2) && <SettingsGroup className="permissions-none" section="agent-permissions-none">
        {ordered.filter((agent) => rank(agent.id) >= 2).map(row)}
      </SettingsGroup>}
      {confirming && <ConfirmDialog title={t("Skip confirmations for every agent")} body={t("Every agent started from Ovis will run commands without asking. Each row's reset puts it back.")}
        confirmLabel={t("Apply")} onConfirm={async () => { skipAll(); setConfirming(false); }} onClose={() => setConfirming(false)} />}
    </SettingsBare.Provider>
  );
}

/** Ovis's own settings first, then the agents with a flag, then those without */
function rank(id: string): number {
  return SAVED.has(id) ? 0 : Object.hasOwn(AGENT_PERMISSIONS, id) ? 1 : NO_FLAG.has(id) ? 2 : 3;
}

/** Settings → Models: the model and effort a new agent starts with, one row per agent whose launch takes them */
export function ModelsPage() {
  const t = useT();
  const { settings, update } = useSettings();
  const { agents } = useHarnesses();
  const name = (id: string, fallback: string): string => agents?.find((agent) => agent.id === id)?.name ?? fallback;
  const others = agents?.filter((agent) => agent.id !== "claude" && agent.id !== "codex" && agent.state.installed === true) ?? [];
  return (
    <SettingsBare.Provider value="rows">
      <SettingsGroup section="agent-models">
        <LaunchDefaultRow agent="claude" name={name("claude", "Claude Code")} mark={<AgentMark agent="claude" size={16} />} model={settings.claudeLaunchModel} effort={settings.claudeLaunchEffort} efforts={CLAUDE_EFFORTS}
          onModel={(claudeLaunchModel) => update({ claudeLaunchModel })} onEffort={(effort) => update({ claudeLaunchEffort: CLAUDE_EFFORTS.find((level) => level === effort) ?? "" })}
          onReset={() => update({ claudeLaunchModel: "", claudeLaunchEffort: "" })} />
        <LaunchDefaultRow agent="codex" name={name("codex", "Codex")} mark={<AgentMark agent="codex" size={16} />} model={settings.codexLaunchModel} effort={settings.codexLaunchEffort} efforts={CODEX_EFFORTS}
          onModel={(codexLaunchModel) => update({ codexLaunchModel })} onEffort={(effort) => update({ codexLaunchEffort: CODEX_EFFORTS.find((level) => level === effort) ?? "" })}
          onReset={() => update({ codexLaunchModel: "", codexLaunchEffort: "" })} />
      </SettingsGroup>
      {others.length > 0 && <p className="settings-hint models-others">{t("The other agents choose their model inside the agent.")}</p>}
    </SettingsBare.Provider>
  );
}

/**
 * Settings → Usage: each plan account Ovis reads, with its plan, how much of its limit is used, when it resets and the
 * PC that read it (the device keeps every PC's latest reading of an account, #4997), then each agent Ovis has no usage
 * source for, greyed. The meters' own settings (Plan limits) head the page.
 */
export function UsagePage({ watching }: { watching: boolean }) {
  const t = useT();
  const { settings } = useSettings();
  const usage = useUsage(settings.showUsage);
  const { agents } = useHarnesses();
  const providers: readonly ShownUsage[] = settings.showUsage ? usage.report?.providers ?? [] : [];
  const read = new Set(providers.map((entry) => entry.id));
  const now = Date.now();
  const line = (entry: ShownUsage): string => {
    const limit = glanceWindow(entry, settings.usageGlance);
    const parts = [
      entry.plan,
      limit === null ? t("No limits read") : `${windowLabel(limit)} ${meterText(limit, settings.usageCount)}`,
      limit === null ? null : formatResetIn(limit.resets_at, now) === null ? null : t("resets in {time}", { time: formatResetIn(limit.resets_at, now)! }),
      entry.readOn === undefined ? t("this PC") : entry.readOn.pc,
    ];
    return parts.filter((part): part is string => part !== null && part !== "").join(" · ");
  };
  const unread = agents?.filter((agent) => { const provider = providerForAgent(agent.id); return provider === null || !read.has(provider); }) ?? [];
  return (
    <SettingsBare.Provider value="rows">
      <PlanLimits watching={watching} />
      {settings.showUsage && <SettingsGroup section="usage-accounts">
        {providers.length === 0
          ? <p className="settings-item settings-hint" role="status">{usage.loading ? t("Loading…") : t("No accounts yet.")}</p>
          : providers.map((entry) => (
            <SettingsRow key={entry.key} mark={<AgentMark agent={PROVIDER_MARK[entry.id]} size={16} />} wide label={entry.account === null ? PROVIDER_NAME[entry.id] : `${PROVIDER_NAME[entry.id]} · ${entry.account}`}>
              <span className="settings-fact usage-line">{line(entry)}</span>
            </SettingsRow>
          ))}
      </SettingsGroup>}
      {agents !== null && unread.length > 0 && <SettingsGroup className="permissions-none" section="usage-none">
        {unread.map((agent) => (
          <SettingsRow key={agent.id} mark={<AgentMark agent={agent.id} size={16} />} label={agent.name} wide>
            <span className="settings-fact">{providerForAgent(agent.id) === null ? t("Ovis can't read this agent's usage") : !settings.showUsage ? t("Plan limits are off") : t("No account signed in")}</span>
          </SettingsRow>
        ))}
      </SettingsGroup>}
    </SettingsBare.Provider>
  );
}

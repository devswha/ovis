import { useState, type ComponentProps, type MouseEvent } from "react";
import { Box, EyeOff, MoreHorizontal, Plug, Plus, RefreshCw, Search, SquareTerminal, Trash2, Unplug } from "lucide-react";

import "./SettingsEnvironmentsPage.css";

import { useT, type Translate } from "../lib/i18n.ts";
import { machineRequest } from "../lib/api.ts";
import { canHideMachine, setHiddenMachines, useHiddenMachines, withMachineHidden } from "../lib/hiddenMachines.ts";
import { pairedPc, type Machine } from "../../shared/machines.ts";
import { RuntimeFacts } from "./SettingsAboutPage.tsx";
import { machineDotState, manageActions, STATE_WORD } from "./MachineSidebar.tsx";
import { RowMenu, type RowMenuItem } from "./RowMenu.tsx";
import { StatusDot, type StatusDotState } from "./StatusDot.tsx";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { SettingsBare, SettingsGroup, SettingsRow } from "./SettingsControls.tsx";

const TAILNET = /(\.ts\.net$)|(^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;

/** how a PC is reached, in the words of Add PC's ways */
function routeWord(machine: Machine, t: Translate): string {
  switch (machine.kind) {
    case "relay": return machine.route === "direct" ? t("Direct") : t("Relay");
    case "ssh": return TAILNET.test(machine.target?.destination.replace(/^.*@/, "").replace(/:\d+$/, "") ?? "") ? "Tailscale" : "SSH";
    case "address": return t("Address");
    case "hc": return "herdr-core";
    case "local": return t("This PC");
  }
}

function dotOf(machine: Machine): StatusDotState {
  const state = machineDotState(machine);
  return state === "connected" ? "ready" : state === "setup" ? "needs-you" : state === "connecting" || state === "reconnecting" ? "checking" : state === "error" ? "failed" : "offline";
}

/**
 * Settings → Environments, as T3 Code's: this PC's terminal runtime (herdr TUI or herdr-core) with its switch, then
 * the other PCs in one list to search, each with how it is reached and its runtime, and the PC actions in its menu
 */
export function EnvironmentsPage({ machines, onAddPc, onConnectPc, ...facts }: ComponentProps<typeof RuntimeFacts> & { machines: readonly Machine[]; onAddPc: () => void; onConnectPc: (machine: Machine) => void }) {
  const t = useT();
  const [query, setQuery] = useState("");
  const others = machines.filter((machine) => machine.kind !== "local");
  const words = query.trim().toLowerCase();
  const shown = others.filter((machine) => words === "" || `${machine.name} ${routeWord(machine, t)}`.toLowerCase().includes(words));
  return <>
    <SettingsBare.Provider value="rows"><RuntimeFacts {...facts} title={t("This PC")} /></SettingsBare.Provider>
    <SettingsGroup section="runtime-kinds">
      <SettingsRow icon={SquareTerminal} label="herdr TUI" description={t("herdr's own terminal app: Ovis shows the terminals it runs.")}>{null}</SettingsRow>
      <SettingsRow icon={Box} label="herdr-core" description={t("The Herdr app's core: terminals run with no herdr window open.")}>{null}</SettingsRow>
    </SettingsGroup>
    <section className="settings-section environments" data-section="environments" aria-label={t("Environments")}>
      <div className="environments-head">
        <h3>{t("Environments")}</h3>
        <button type="button" className="btn btn-ghost" onClick={onAddPc}><Plus aria-hidden="true" />{t("Add PC")}</button>
      </div>
      <div className="settings-card">
        {others.length > 0 && <div className="environments-search">
          <Search aria-hidden="true" />
          <input type="search" className="input" value={query} placeholder={t("Find a PC")} aria-label={t("Find a PC")} autoComplete="off" spellCheck={false} onChange={(event) => setQuery(event.target.value)} />
        </div>}
        {shown.length === 0
          ? <p className="settings-item settings-hint">{others.length === 0 ? t("No other PCs yet. Add one with Add PC.") : t("No PC matches.")}</p>
          : <ul className="environments-list">{shown.map((machine) => <EnvironmentRow key={machine.id} machine={machine} machines={machines} onConnectPc={onConnectPc} />)}</ul>}
      </div>
    </section>
  </>;
}

function EnvironmentRow({ machine, machines, onConnectPc }: { machine: Machine; machines: readonly Machine[]; onConnectPc: (machine: Machine) => void }) {
  const t = useT();
  const hidden = useHiddenMachines();
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mutate = async (method: string, body?: unknown): Promise<void> => {
    setBusy(true);
    try { await machineRequest(`/${encodeURIComponent(machine.id)}`, method, body); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  };
  const canHide = canHideMachine(machines, hidden, machine.id);
  const items = manageActions(machine, { busy, canHide }).flatMap(({ id, disabled }): RowMenuItem[] => {
    switch (id) {
      case "toggle": return [{ id, disabled, label: t(machine.enabled ? "Disconnect" : "Connect"), icon: machine.enabled ? Unplug : Plug, run: () => void mutate("PATCH", { enabled: !machine.enabled }) }];
      case "setup": return [{ id, disabled, label: t("Reconnect / setup"), icon: RefreshCw, run: () => onConnectPc(machine) }];
      case "hide": return [{ id, disabled, label: t("Hide on this device"), icon: EyeOff, run: () => setHiddenMachines(withMachineHidden(machines, hidden, machine.id, true)) }];
      case "remove": return [{ id, disabled, label: t("Remove PC…"), icon: Trash2, danger: true, divider: true, run: () => setRemoving(true) }];
      case "rename": case "update": return [];
    }
  });
  const open = (event: MouseEvent<HTMLElement>): void => {
    if (items.length === 0) return;
    event.preventDefault();
    setMenu(event.currentTarget.querySelector<HTMLElement>(".environments-more") ?? event.currentTarget);
  };
  const runtime = machine.state === "connected" ? [machine.runtime === "herdr-core" ? "herdr-core" : "herdr TUI", machine.herdr?.version].filter(Boolean).join(" ") : t(STATE_WORD[machine.state]);
  return (
    <li className="environments-row" data-machine={machine.id} onContextMenu={open}>
      <StatusDot state={dotOf(machine)} size="inline" />
      <span className="environments-name settings-label">{machine.name}</span>
      <span className="environments-route">{routeWord(machine, t)}</span>
      <span className="environments-runtime">{runtime}</span>
      {items.length > 0 && <button type="button" className="icon-button environments-more" aria-label={t("More actions for {name}", { name: machine.name })} title={t("More actions for {name}", { name: machine.name })} onClick={(event) => setMenu(event.currentTarget)}><MoreHorizontal aria-hidden="true" /></button>}
      {error !== null && <span className="settings-hint environments-error" role="alert">{error}</span>}
      {menu && <RowMenu anchor={menu} title={machine.name} items={items} onClose={() => setMenu(null)} />}
      {removing && <ConfirmDialog title={t("Remove PC {name}?", { name: machine.name })} body={t(pairedPc(machine) ? "Removes this PC here. To end its access too, revoke it under Phone & devices on that PC." : "Removes this registration. Remote sessions keep running.")} confirmLabel={t("Remove PC")}
        onConfirm={async () => { await machineRequest(`/${encodeURIComponent(machine.id)}`, "DELETE"); setRemoving(false); }} onClose={() => setRemoving(false)} />}
    </li>
  );
}

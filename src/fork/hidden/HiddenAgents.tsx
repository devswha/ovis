import { Eye } from "lucide-react";
import type { Machine } from "../../../shared/machines.ts";
import { displayPaneTitle, StatusBadge } from "../../components/Sidebar.tsx";
import { useT } from "../../lib/i18n.ts";
import { paneStatus } from "../../lib/status.ts";
import { hiddenMachines } from "./hiddenAgents.ts";
import { forkHideItem } from "./hideItem.ts";
import "./HiddenAgents.css";

export function HiddenAgents({ machines, shown, watching, onSelect }: {
  machines: readonly Machine[]; shown: readonly Machine[]; watching: boolean; onSelect(machineId: string, paneId: string): void;
}) {
  const t = useT();
  const rows = hiddenMachines(machines, shown).flatMap((machine) => (machine.snapshot?.panes ?? []).map((pane) => ({ machine, pane })));
  if (rows.length === 0) return null;
  return <details className="fork-hidden-agents">
    <summary>{t("Hidden agents")}</summary>
    <ul>
      {rows.map(({ machine, pane }) => {
        const unhide = forkHideItem(machine.id, pane, t, watching)[0];
        const title = displayPaneTitle(pane);
        const online = machine.state === "connected";
        return <li key={JSON.stringify([machine.id, pane.pane_id])}>
          <button type="button" className="btn btn-ghost" disabled={!online} onClick={() => onSelect(machine.id, pane.pane_id)}>
            <span>{title}</span><StatusBadge status={paneStatus(pane)} />
          </button>
          {unhide && <button type="button" className="icon-button" aria-label={unhide.label} title={unhide.label}
            disabled={!online || unhide.disabled} onClick={unhide.run}><Eye aria-hidden="true" /></button>}
        </li>;
      })}
    </ul>
  </details>;
}

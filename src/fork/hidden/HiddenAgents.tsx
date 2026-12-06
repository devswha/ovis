import { ChevronDown, ChevronRight, Eye } from "lucide-react";
import { useState } from "react";
import { paneStorageId, type Machine } from "../../../shared/machines.ts";
import { AgentRowBody, agentRowTitle } from "../../components/AgentSidebar.tsx";
import { useT } from "../../lib/i18n.ts";
import { agentContext, paneMark, sidebarAgents } from "../../lib/sidebarAgents.ts";
import { paneStatus } from "../../lib/status.ts";
import { hiddenMachines } from "./hiddenAgents.ts";
import { forkHideItem } from "./hideItem.ts";
import "./HiddenAgents.css";

export function HiddenAgents({ machines, shown, watching, onSelect }: {
  machines: readonly Machine[]; shown: readonly Machine[]; watching: boolean; onSelect(machineId: string, paneId: string): void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const rows = hiddenMachines(machines, shown).flatMap((machine) => sidebarAgents(machine.snapshot).map((entry) => ({ machine, entry })));
  if (rows.length === 0) return null;
  const Caret = open ? ChevronDown : ChevronRight;
  return <div className="fork-hidden-dock"><ul className="agent-list fork-hidden-agents">
    <li className="agent-background-label agent-resting-label">
      <button type="button" className="agent-background-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Caret className="agent-section-caret" aria-hidden="true" />
        <span>{t("+{n} hidden", { n: rows.length })}</span>
      </button>
    </li>
    {open && rows.map(({ machine, entry }) => {
      const { pane, workspace } = entry;
      const unhide = forkHideItem(machine.id, pane, t, watching)[0];
      const { title } = agentRowTitle({ machine, entry }, false);
      const context = agentContext({ agentLabel: null, title, markAgent: null, machineName: null, workspaceLabel: workspace.label, tabName: null }).filter((part) => part !== title).join(" · ");
      const online = machine.state === "connected";
      return <li className={`agent-item${online ? "" : " is-offline"}`} key={paneStorageId(machine.id, pane.pane_id)}>
        <button type="button" className="agent-select agent-row" disabled={!online} onClick={() => onSelect(machine.id, pane.pane_id)}>
          <AgentRowBody mark={paneMark(entry)} markKind={null} title={title} name={entry.agent?.name?.trim() || null} context={context} tokens={[]} status={paneStatus(pane)} muted={false} role={pane.agent_role} />
        </button>
        {unhide && <button type="button" className="sidebar-row-action" aria-label={unhide.label} title={unhide.label}
          disabled={!online || unhide.disabled} onClick={unhide.run}><Eye aria-hidden="true" /></button>}
      </li>;
    })}
  </ul></div>;
}

import { ChevronDown, ChevronRight, Ellipsis } from "lucide-react";
import { useMemo, useState } from "react";
import { paneStorageId, type Machine } from "../../../shared/machines.ts";
import { useAgentOwnMenu } from "../../components/agentOwnMenu.ts";
import { AgentRowBody, agentRowTitle } from "../../components/AgentSidebar.tsx";
import { RowMenu } from "../../components/RowMenu.tsx";
import { onRowContextMenu } from "../../components/Sidebar.tsx";
import { useT } from "../../lib/i18n.ts";
import { agentContext, paneMark, sidebarAgents } from "../../lib/sidebarAgents.ts";
import { paneStatus } from "../../lib/status.ts";
import { hiddenMachines } from "./hiddenAgents.ts";

export function HiddenAgents({ machines, shown, watching, onSelect }: {
  machines: readonly Machine[]; shown: readonly Machine[]; watching: boolean; onSelect(machineId: string, paneId: string): void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<{ key: string; anchor: HTMLElement; point?: { x: number; y: number }; previousFocus?: HTMLElement | null } | null>(null);
  const hidden = useMemo(() => hiddenMachines(machines, shown), [machines, shown]);
  // the same items as an agent row in the roster above: Unhide stands among them
  const own = useAgentOwnMenu(hidden, watching);
  const rows = hidden.flatMap((machine) => sidebarAgents(machine.snapshot).map((entry) => ({ machine, entry })));
  if (rows.length === 0) return null;
  const menuRow = menu === null ? undefined : rows.find(({ machine, entry }) => paneStorageId(machine.id, entry.pane.pane_id) === menu.key);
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
      const key = paneStorageId(machine.id, pane.pane_id);
      const toggleMenu = (anchor: HTMLElement, point?: { x: number; y: number }, previousFocus?: HTMLElement | null): void =>
        setMenu(menu?.key === key ? null : { key, anchor, point, previousFocus });
      const { title } = agentRowTitle({ machine, entry }, false);
      const context = agentContext({ agentLabel: null, title, markAgent: null, machineName: null, workspaceLabel: workspace.label, tabName: null }).filter((part) => part !== title).join(" · ");
      const online = machine.state === "connected";
      return <li className={`agent-item${online ? "" : " is-offline"}`} key={key}
        onMouseDownCapture={(event) => { if (event.button === 2 || (event.button === 0 && event.ctrlKey)) event.preventDefault(); }}
        onContextMenu={(event) => onRowContextMenu(event, toggleMenu)}>
        <button type="button" className="agent-select agent-row" disabled={!online} onClick={() => onSelect(machine.id, pane.pane_id)}>
          <AgentRowBody mark={paneMark(entry)} markKind={null} title={title} name={entry.agent?.name?.trim() || null} context={context} tokens={[]} status={paneStatus(pane)} muted={false} role={pane.agent_role} />
        </button>
        <div className="agent-actions">
          <button type="button" className="sidebar-row-action row-menu-toggle" aria-label={t("More for {title}", { title })} aria-haspopup="menu" aria-expanded={menu?.key === key} onClick={(event) => toggleMenu(event.currentTarget)}>
            <Ellipsis aria-hidden="true" />
          </button>
        </div>
      </li>;
    })}
    {menu !== null && menuRow !== undefined && <RowMenu anchor={menu.anchor} point={menu.point} restoreFocusTo={menu.previousFocus} title={agentRowTitle(menuRow, false).title} onClose={() => setMenu(null)}
      items={own.items(menuRow, { listed: false })} />}
  </ul></div>;
}

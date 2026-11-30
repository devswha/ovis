import type { ReactNode } from "react";

import type { Machine } from "../../../shared/machines.ts";
import { agentGroup, type AgentGroup, type AgentRow } from "../../lib/agentRoster.ts";
import type { AgentStatus } from "../../../shared/protocol.ts";
import { useT } from "../../lib/i18n.ts";
import { inboxStateWord } from "../../lib/inboxRow.ts";
import { DETACHED, usePaneBranch } from "../../lib/paneBranch.ts";
import { useSettings } from "../../lib/settings.ts";
import { moodOf, Pet, speciesOf } from "./Pet.tsx";
import "./office.css";

/** a pet's height in the office, Pixel HQ's desk at its full size */
const PET_HEIGHT = 46;

interface OfficeProps {
  /** the rows the Agents section shows, in its order */
  rows: readonly AgentRow[];
  /** every PC, so the selected pane's workspace is found even on a PC that runs no agent */
  machines: readonly Machine[];
  title: (row: AgentRow) => string;
  status: (row: AgentRow) => AgentStatus | undefined;
  selected: { machineId: string; paneId: string | null };
  onSelect: (machineId: string, paneId: string) => void;
  /** the Agents section's own list, drawn while Settings → Friends is on Friends */
  children: ReactNode;
}

/**
 * Settings → Friends → Pixel office: the Agents section's list drawn as Pixel HQ's office
 * (mods/company-agents/scene.js and duck.js, MIT, see THIRD_PARTY_NOTICES.md), one desk per agent row.
 * The room takes Ovis's tokens (office.css); only the pets keep their harness's colors.
 */
export function ForkAgentsOffice({ rows, machines, title, status, selected, onSelect, children }: OfficeProps) {
  const { settings } = useSettings();
  const t = useT();
  if (settings.agentsView !== "office") return <>{children}</>;
  // like Pixel HQ's floors: only the agents of the workspace the selected pane is in
  const workspace = settings.officeThisWorkspace ? selectedWorkspace(machines, selected) : null;
  const seated = settings.officeThisWorkspace ? rows.filter(({ machine, entry }) => machine.id === workspace?.machineId && entry.pane.workspace_id === workspace.id) : rows;
  return <div className="fork-office" role="group" aria-label={t("Pixel office")}>
    <OfficeWall />
    {seated.length === 0
      ? <p className="fork-office-empty">{t("No agents in this workspace")}</p>
      : <ul className="fork-office-floor">
        {seated.map((row) => <Desk key={`${row.machine.id}\n${row.entry.pane.pane_id}`} row={row} title={title(row)} group={agentGroup(status(row))}
          selected={row.machine.id === selected.machineId && row.entry.pane.pane_id === selected.paneId} onSelect={onSelect} />)}
      </ul>}
  </div>;
}

function selectedWorkspace(machines: readonly Machine[], { machineId, paneId }: OfficeProps["selected"]): { machineId: string; id: string } | null {
  const machine = machines.find((candidate) => candidate.id === machineId);
  const pane = machine?.snapshot?.panes.find((candidate) => candidate.pane_id === paneId);
  return pane === undefined ? null : { machineId, id: pane.workspace_id };
}

function Desk({ row, title, group, selected, onSelect }: { row: AgentRow; title: string; group: AgentGroup; selected: boolean; onSelect: OfficeProps["onSelect"] }) {
  const t = useT();
  const { machine, entry } = row;
  const online = machine.state === "connected";
  const known = usePaneBranch(machine.id, entry.pane.workspace_id);
  const branch = known === DETACHED ? null : known;
  const species = speciesOf(entry.canonicalAgent ?? entry.pane.agent);
  const state = online ? inboxStateWord(group, t) : t("Offline");
  return <li className="fork-office-desk" data-machine={machine.id} data-pane={entry.pane.pane_id} data-state={online ? group : undefined}>
    <button type="button" className="fork-office-seat" disabled={!online} aria-current={selected ? "true" : undefined}
      aria-label={[title, state, branch].filter(Boolean).join(" · ")} title={[title, branch].filter(Boolean).join("\n")} onClick={() => onSelect(machine.id, entry.pane.pane_id)}>
      <span className="fork-office-cubicle" aria-hidden="true">
        <span className="fork-office-chair" />
        <Pet species={species} mood={moodOf(online ? group : "idle")} height={PET_HEIGHT} />
        <span className="fork-office-table" />
      </span>
      <span className="fork-office-name" aria-hidden="true">{title}</span>
      {branch !== null && <span className="fork-office-branch" aria-hidden="true">{branch}</span>}
    </button>
  </li>;
}

/**
 * scene.js's back wall: a band under the ceiling, two windows onto the city (one when narrow), the server
 * rack in the corner with a light per unit, and the skirting. Drawn in Ovis's tokens, so it follows the theme.
 */
function OfficeWall() {
  return <div className="fork-office-wall" aria-hidden="true">
    {[0, 1].map((window) => <span key={window} className="fork-office-window">
      {CITY[window]!.map((height, building) => <span key={building} className="fork-office-building" style={{ height: `${height}%` }}>
        {building % 2 === window && <span className="fork-office-light" />}
      </span>)}
    </span>)}
    <span className="fork-office-rack">
      {RACK_LIGHTS.map((light, unit) => <span key={unit} className="fork-office-unit"><span className="fork-office-led" data-light={light} /></span>)}
    </span>
  </div>;
}

// scene.js's skyline: six buildings a window, of the heights its seeded rnd() gave them
const CITY = [[38, 62, 30, 74, 46, 56], [52, 34, 68, 42, 80, 36]] as const;
// the rack's unit lights, scene.js's LIGHTS[[2, 2, 0, 3, 2, 1]], as status tokens
const RACK_LIGHTS = ["done", "done", "blocked", "working", "done"] as const;

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import type { Machine } from "../../../shared/machines.ts";
import { agentGroup, type AgentGroup, type AgentRow } from "../../lib/agentRoster.ts";
import type { AgentStatus } from "../../../shared/protocol.ts";
import { useT, type Translate } from "../../lib/i18n.ts";
import { inboxStateWord } from "../../lib/inboxRow.ts";
import { DETACHED, usePaneBranch } from "../../lib/paneBranch.ts";
import { sidebarPinKey } from "../../lib/sidebarPins.ts";
import { useSettings } from "../../lib/settings.ts";
import { OfficeDesk, type Intern } from "./Desk.tsx";
import { deskPlan, HORIZON, OFFICE_HEIGHT, since, type DeskPlan } from "./layout.ts";
import { moodOf, speciesOf } from "./Pet.tsx";
import { OfficeBoard, OfficeRoom } from "./Room.tsx";
import { ROOM_COLORS } from "./scene.ts";
import "./office.css";

interface OfficeProps {
  /** the rows the Agents section shows, in its order */
  rows: readonly AgentRow[];
  /** every PC, so the selected pane's workspace is found even on a PC that runs no agent */
  machines: readonly Machine[];
  title: (row: AgentRow) => string;
  status: (row: AgentRow) => AgentStatus | undefined;
  selected: { machineId: string; paneId: string | null };
  onSelect: (machineId: string, paneId: string) => void;
  /** the Agents section's own list, drawn unless Fork settings → Agents section is on Pixel office */
  children: ReactNode;
}

interface Seated { machine: { id: string }; entry: { pane: { pane_id: string; parent_pane_id?: string } } }
const keyOf = ({ machine, entry }: Seated): string => sidebarPinKey(machine.id, entry.pane.pane_id);
const parentKey = ({ machine, entry }: Seated): string | undefined => entry.pane.parent_pane_id === undefined ? undefined : sidebarPinKey(machine.id, entry.pane.parent_pane_id);

/**
 * Each agent's desk and its interns: a sub-agent (a pane its agent's pane started) sits at the front of its top agent's
 * desk. Panes whose parents loop take the first of them as their desk's agent.
 */
export function seatRows<Row extends Seated>(rows: readonly Row[]): { lead: Row; interns: Row[] }[] {
  const byKey = new Map(rows.map((row) => [keyOf(row), row]));
  const topOf = (row: Row): Row => {
    const seen = new Set<Row>();
    let up = row;
    for (let next = byKey.get(parentKey(up) ?? ""); next !== undefined && !seen.has(next); next = byKey.get(parentKey(up) ?? "")) { seen.add(up); up = next; }
    return up;
  };
  const tops = new Map(rows.map((row) => [row, topOf(row)]));
  const desks = new Map<Row, Row[]>(rows.filter((row) => tops.get(row) === row).map((row) => [row, []]));
  for (const row of rows) {
    if (desks.has(row)) continue;
    const interns = desks.get(tops.get(row)!);
    if (interns === undefined) desks.set(row, []); else interns.push(row);
  }
  return [...desks].map(([lead, interns]) => ({ lead, interns }));
}

/** the minute now, as Date.now() rounds it, the next one at its turn: the wall clock, the sky and the board follow it */
function useMinute(): number {
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60000) * 60000);
  useEffect(() => {
    let timer = window.setTimeout(function tick() {
      setMinute(Math.floor(Date.now() / 60000) * 60000);
      timer = window.setTimeout(tick, 60000 - (Date.now() % 60000) + 50);
    }, 60000 - (Date.now() % 60000) + 50);
    return () => window.clearTimeout(timer);
  }, []);
  return minute;
}

/** the section's width, the office's own: Pixel HQ lays its wall and desks out for it */
function useWidth(): [(node: HTMLDivElement | null) => void, number] {
  const [width, setWidth] = useState(268);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((node: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (node === null || typeof ResizeObserver === "undefined") return;
    observer.current = new ResizeObserver(([entry]) => { const next = Math.floor(entry?.contentRect.width ?? 0); if (next > 0) setWidth(next); });
    observer.current.observe(node);
  }, []);
  return [ref, width];
}

/**
 * Fork settings → Agents section → Pixel office: the Agents section drawn as Pixel HQ's office (mods/company-agents/scene.js,
 * main.js and duck.js, MIT, see THIRD_PARTY_NOTICES.md), a desk per agent with its sub-agents at the front.
 * The room's base surfaces take Ovis's tokens (office.css); the props and the pets keep their own colors.
 */
export function ForkAgentsOffice({ rows, machines, title, status, selected, onSelect, children }: OfficeProps) {
  const { settings } = useSettings();
  const t = useT();
  const [measure, width] = useWidth();
  const minute = useMinute();
  if (settings.agentsView !== "office") return <>{children}</>;
  // like Pixel HQ's floors: only the agents of the workspace the selected pane is in
  const workspace = settings.officeThisWorkspace ? selectedWorkspace(machines, selected) : null;
  const shown = settings.officeThisWorkspace ? rows.filter(({ machine, entry }) => machine.id === workspace?.machineId && entry.pane.workspace_id === workspace.id) : rows;
  const desks = seatRows(shown);
  const groupOf = (row: AgentRow): AgentGroup => row.machine.state === "connected" ? agentGroup(status(row)) : "idle";
  const plan = deskPlan(width, desks.length, true);
  const height = desks.length === 0 ? HORIZON + 48 : plan.height;
  const board = shown.map((row) => ({ name: title(row), status: groupOf(row), changedAt: row.entry.pane.changed_at }));
  const load = desks.reduce((n, { interns }) => n + interns.filter((row) => groupOf(row) === "working").length, 0);
  const needYou = board.filter((agent) => agent.status === "blocked").length;
  return <div ref={measure} className="fork-office" role="group" aria-label={t("Pixel office")} style={{ ...ROOM_COLORS, height } as CSSProperties}>
    <OfficeRoom width={width} height={height} minute={minute} room={OFFICE_HEIGHT} needYou={needYou} load={load}
      shipped={board.filter((agent) => agent.status === "done").length} needYouWord={t("Needs you").toUpperCase()} />
    <OfficeBoard width={width} room={OFFICE_HEIGHT} office={height} agents={board} load={load} now={minute} />
    {desks.length === 0
      ? <p className="fork-office-empty" style={{ top: HORIZON + 12 }}>{t("No agents in this workspace")}</p>
      : <ul className="fork-office-floor">
        {desks.map(({ lead, interns }, k) => <Seat key={keyOf(lead)} row={lead} interns={interns} plan={plan} at={plan.at(k)} title={title} groupOf={groupOf} now={minute}
          selectedPane={selected} onSelect={onSelect} />)}
      </ul>}
  </div>;
}

function selectedWorkspace(machines: readonly Machine[], { machineId, paneId }: OfficeProps["selected"]): { machineId: string; id: string } | null {
  const machine = machines.find((candidate) => candidate.id === machineId);
  const pane = machine?.snapshot?.panes.find((candidate) => candidate.pane_id === paneId);
  return pane === undefined ? null : { machineId, id: pane.workspace_id };
}

interface SeatProps {
  row: AgentRow;
  interns: readonly AgentRow[];
  plan: DeskPlan;
  at: readonly [number, number];
  title: OfficeProps["title"];
  groupOf: (row: AgentRow) => AgentGroup;
  now: number;
  selectedPane: OfficeProps["selected"];
  onSelect: OfficeProps["onSelect"];
}

function Seat({ row, interns, plan, at, title, groupOf, now, selectedPane, onSelect }: SeatProps) {
  const t = useT();
  const { machine, entry } = row;
  const selected = machine.id === selectedPane.machineId && entry.pane.pane_id === selectedPane.paneId;
  const online = machine.state === "connected";
  const known = usePaneBranch(machine.id, entry.pane.workspace_id);
  const branch = known === DETACHED ? null : known;
  const group = groupOf(row);
  const name = title(row);
  const ago = entry.pane.changed_at === undefined || plan.cellW < 90 ? null : since(now - entry.pane.changed_at);
  const words = [name, online ? inboxStateWord(group, t) : t("Offline"), branch, internsWord(interns.length, t)].filter(Boolean);
  const pets: Intern[] = interns.map((intern) => ({
    key: keyOf(intern), species: speciesOf(intern.entry.canonicalAgent ?? intern.entry.pane.agent), mood: moodOf(groupOf(intern)),
    label: `${title(intern)} · ${online ? inboxStateWord(groupOf(intern), t) : t("Offline")}`, selected: intern.machine.id === selectedPane.machineId && intern.entry.pane.pane_id === selectedPane.paneId,
    onSelect: () => onSelect(intern.machine.id, intern.entry.pane.pane_id),
  }));
  return <OfficeDesk plan={plan} at={at} species={speciesOf(entry.canonicalAgent ?? entry.pane.agent)} mood={moodOf(group)} done={online && group === "done"}
    plate={selected ? "selected" : online && group === "blocked" ? "blocked" : "plain"} name={ago === null ? name : `${name} · ${ago}`} branch={branch}
    interns={pets} online={online} selected={selected} label={words.join(" · ")} tooltip={words.join("\n")}
    data={{ machine: machine.id, pane: entry.pane.pane_id, state: online ? group : undefined }} onSelect={() => onSelect(machine.id, entry.pane.pane_id)} />;
}

const internsWord = (count: number, t: Translate): string | null => count === 0 ? null : count === 1 ? t("1 sub-agent") : t("{count} sub-agents", { count });

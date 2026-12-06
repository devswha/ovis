import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { LOCAL_MACHINE, type Machine } from "../../../shared/machines.ts";
import { getJson } from "../../lib/api.ts";
import { agentGroup, type AgentGroup, type AgentRow } from "../../lib/agentRoster.ts";
import type { AgentStatus } from "../../../shared/protocol.ts";
import { useT, type Translate } from "../../lib/i18n.ts";
import { DETACHED, usePaneBranch } from "../../lib/paneBranch.ts";
import { sidebarPinKey } from "../../lib/sidebarPins.ts";
import { useSettings } from "../../lib/settings.ts";
import { fullHeightOffice } from "../settings/settings.ts";
import { usePhoneSheetBack } from "../../lib/sheetHistory.ts";
import { SOLO_PANE_QUERY } from "../../lib/paneCanvas.ts";
import { useFocusTrap } from "../../lib/useFocusTrap.ts";
import { SpeakEveryoneButton, useSpeaksReplies } from "../voice/speakReplies.tsx";
import { useOfficeHeaderSlot } from "./headerSlot.tsx";
import { useSpeaking } from "../voice/speech.ts";
import { OfficeDesk, type Intern } from "./Desk.tsx";
import { deskPlan, dropRows, dropSpot, seatAt, seatDesks, since, type DeskPlan, type Seat as DeskSeat } from "./layout.ts";
import { moodOf, speciesOf } from "./Pet.tsx";
import { OfficeBoard, OfficeRoom, type BoardPlace } from "./Room.tsx";
import { lastViewedPane } from "../../lib/lastViewedPane.ts";
import type { PressActions } from "./press.ts";
import { TalkButton, TalkUnsent, TalkContext, useSpokeDone, useTalk, useTalkMode, type TalkTarget } from "./talk.tsx";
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
  /** the agent's menu, its row's (AgentSidebar.tsx) */
  onMenu: (row: AgentRow, anchor: HTMLElement, point: { x: number; y: number }) => void;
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

interface OfficeBox {
  width: number;
  /** what the section stretches the office to */
  height: number;
  /** clearance for the footer and folded hidden row that office.css lays over the floor */
  foot: number;
  /** the height the desks have to fit in, once they did not fit what the list shows; null lays them out as Pixel HQ does */
  room: number | null;
}

/** how far the office was scrolled, so a trip to the inbox or a fold of the section comes back to the same desks */
let scrolled = 0;

/**
 * The office's own size and its list's: its width is the section's, which Pixel HQ lays its wall and desks out for, and
 * its height what the section gives it (office.css stretches it to the section), so the floor runs down to the bottom as
 * Pixel HQ's does. Once the desks overflow what the list shows, `room` is that height, and they shrink to fit it. A drag of the divider resizes it once a frame.
 */
function useBox(): [(node: HTMLDivElement | null) => void, OfficeBox, { current: HTMLDivElement | null }] {
  const [box, setBox] = useState<OfficeBox>({ width: 268, height: 0, foot: 0, room: null });
  const done = useRef<(() => void) | null>(null);
  const list = useRef<HTMLElement | null>(null);
  const office = useRef<HTMLDivElement | null>(null);
  const ref = useCallback((node: HTMLDivElement | null) => {
    done.current?.();
    done.current = null;
    office.current = node;
    list.current = node?.parentElement ?? null;
    const scroller = list.current;
    if (node === null || scroller === null || typeof ResizeObserver === "undefined") return;
    const below = node.closest(".agents-sidebar")?.nextElementSibling;
    const foot = below?.matches(".sidebar-footer") ? below : null;
    let hidden: Element | null = null;
    const read = () => {
      const width = node.clientWidth, height = node.clientHeight;
      if (width === 0) return;
      const footer = foot?.getBoundingClientRect().height ?? 0;
      const under = Math.ceil(footer + (hidden?.getBoundingClientRect().height ?? 0));
      scroller.style.setProperty("--fork-office-footer-height", `${footer}px`);
      scroller.style.setProperty("--fork-office-overlay-room", `${Math.max(0, scroller.clientHeight - footer)}px`);
      const shows = scroller.clientHeight - under - node.offsetTop;
      const overflows = scroller.scrollHeight > scroller.clientHeight + 1;
      setBox((was) => {
        // it follows a list that overflows or grows, and keeps still while the section shrinks to the desks it fits
        const room = overflows || (was.room !== null && shows > was.room) ? shows : was.room;
        return was.width === width && was.height === height && was.foot === under && was.room === room ? was : { width, height, foot: under, room };
      });
    };
    const observer = new ResizeObserver(read);
    for (const target of [node, scroller, foot]) if (target !== null) observer.observe(target);
    // The hidden roster can appear or disappear without resizing the office or its scrollport.
    const watchHidden = () => {
      if (hidden !== null) observer.unobserve(hidden);
      hidden = scroller.querySelector(":scope > .fork-hidden-dock .agent-background-toggle");
      if (hidden !== null) observer.observe(hidden);
      read();
    };
    const roster = new window.MutationObserver(watchHidden);
    roster.observe(scroller, { childList: true });
    watchHidden();
    const keep = () => { scrolled = scroller.scrollTop; };
    scroller.addEventListener("scroll", keep, { passive: true });
    done.current = () => { observer.disconnect(); roster.disconnect(); scroller.removeEventListener("scroll", keep); };
  }, []);
  // put back once the list shows again, after a mount or an unfold, which start at its top; never while it shows
  const showing = useRef(false);
  useLayoutEffect(() => {
    const scroller = list.current, shows = scroller !== null && scroller.clientHeight > 0;
    if (shows && !showing.current) scroller.scrollTop = scrolled;
    showing.current = shows;
  });
  return [ref, box, office];
}

/** where this device's desks were put by hand, by agent (lib/sidebarPins.ts's key) */
const SEATS_KEY = "ovis:office-seats";
type Seats = Readonly<Record<string, DeskSeat>>;

function readSeats(): Seats {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(SEATS_KEY) ?? "{}");
    if (saved === null || typeof saved !== "object") return {};
    return Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, DeskSeat] =>
      Array.isArray(entry[1]) && entry[1].length === 2 && entry[1].every((n) => typeof n === "number" && Number.isFinite(n))));
  } catch { return {}; }
}

function useSeats(): [Seats, (next: Seats, save: boolean) => void] {
  const [seats, setSeats] = useState(readSeats);
  const change = useCallback((next: Seats, save: boolean) => {
    setSeats(next);
    if (save) try { window.localStorage.setItem(SEATS_KEY, JSON.stringify(next)); } catch {}
  }, []);
  return [seats, change];
}

/** GitHub's search reads a local midnight with its offset: 2026-11-30T00:00:00-06:00 */
function localMidnight(at: number): string {
  const day = new Date(at), pad = (n: number): string => String(n).padStart(2, "0");
  const offset = -day.getTimezoneOffset(), sign = offset < 0 ? "-" : "+";
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}T00:00:00${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
}

/** the last count read for each workspace and day, so an office drawn again (back from the inbox, an unfold) shows it at once */
const mergedSeen = new Map<string, number>();

/**
 * How many pull requests of the workspace's repository merged today, for the board: read through this PC's gh when the
 * office shows one of its workspaces, again whenever one of its agents finishes and when the day turns. Unknown
 * (another PC's workspace, no gh, no GitHub repository) it is undefined, and the board shows the name alone.
 */
function useMergedToday(workspace: { machineId: string; id: string } | null, finished: number, minute: number): number | undefined {
  const [merged, setMerged] = useState<{ key: string; count: number } | null>(null);
  const local = workspace !== null && workspace.machineId === LOCAL_MACHINE;
  const since = localMidnight(minute);
  const key = local ? `${workspace.id}\n${since}` : "";
  useEffect(() => {
    if (!local) return;
    let live = true;
    getJson<{ merged: number }>(`/api/fork/github/merged?workspace_id=${encodeURIComponent(workspace.id)}&since=${encodeURIComponent(since)}`, { cache: "no-store" })
      .then(({ merged: count }) => {
        if (typeof count !== "number") return;
        mergedSeen.set(key, count);
        if (live) setMerged({ key, count });
      }, () => {});
    return () => { live = false; };
  }, [local, workspace?.id, since, key, finished]);
  return merged !== null && merged.key === key ? merged.count : mergedSeen.get(key);
}

interface OfficeWorkspace { machineId: string; id: string; label: string | undefined }

function sameWorkspace(a: OfficeWorkspace | null, b: OfficeWorkspace | null): boolean {
  return a?.machineId === b?.machineId && a?.id === b?.id;
}

interface Drag { key: string; grab: readonly [number, number]; at: readonly [number, number]; lastRow: number; cell: number }

/**
 * Fork settings → Agents section → Pixel office: the Agents section drawn as Pixel HQ's office (mods/company-agents/scene.js,
 * main.js and duck.js, MIT, see THIRD_PARTY_NOTICES.md), a desk per agent with its sub-agents at the front.
 * The room's base surfaces take Ovis's tokens (office.css); the props and the pets keep their own colors.
 */
export function ForkAgentsOffice({ rows, machines, title, status, selected, onSelect, onMenu, children }: OfficeProps) {
  const { settings } = useSettings();
  const t = useT();
  const [measure, { width, height: given, foot, room }, office] = useBox();
  const minute = useMinute();
  const [seats, setSeats] = useSeats();
  const [drag, setDrag] = useState<Drag | null>(null);
  const on = settings.agentsView === "office";
  const followWorkspace = on && settings.officeThisWorkspace && !fullHeightOffice(settings);
  const [filter, setFilter] = useState<OfficeWorkspace | null>(null);
  const filtered = machines.find((machine) => machine.id === filter?.machineId)?.snapshot?.workspaces.find((place) => place.workspace_id === filter?.id);
  const workspace = followWorkspace ? selectedWorkspace(machines, selected)
    : on && filter !== null && filtered !== undefined ? { ...filter, label: filtered.label } : null;
  const finished = workspace === null ? 0 : rows.filter((row) => row.machine.id === workspace.machineId && row.entry.pane.workspace_id === workspace.id && agentGroup(status(row)) === "done").length;
  const merged = useMergedToday(workspace, finished, minute);
  const talk = useTalkMode(on && settings.readAloud, selected.paneId === null ? null : { key: sidebarPinKey(selected.machineId, selected.paneId), machineId: selected.machineId, paneId: selected.paneId });
  // the keyboard stays in the overlay: the space bar talks, and Tab never reaches the header's toggle of the phone
  // drawer it was opened from (now closed, talk.tsx's TalkButton), which would open it again over the office
  const trap = useFocusTrap<HTMLDivElement>(talk.open, { startOnSurface: true });
  const surface = useCallback((node: HTMLDivElement | null) => { measure(node); trap.current = node; }, [measure, trap]);
  // leaving it draws the office anew in the sidebar, so the trap's opener is gone: the keyboard goes to its button again,
  // or on a phone, where it now sits in the closed drawer, to the header's toggle that opens it (App.tsx)
  const talked = useRef(false);
  useLayoutEffect(() => {
    const left = talked.current && !talk.open, node = office.current, active = document.activeElement;
    talked.current = talk.open;
    if (!left || node === null || (active !== null && active !== document.body && !node.contains(active))) return;
    const phone = window.matchMedia(SOLO_PANE_QUERY).matches && node.closest("#workspace-drawer:not(.is-open)") !== null;
    // the toggle may stand in the header's row (headerSlot.tsx), out of the office
    const back = phone ? document.getElementById("drawer-toggle") : document.querySelector<HTMLElement>(".fork-office-talk-toggle");
    back?.focus({ preventScroll: true });
  }, [talk.open, office]);
  // a phone's Back leaves it, as it closes the app's other surfaces
  usePhoneSheetBack(() => talk.setOpen(false), talk.open);
  // the full-height office's buttons stand in the header's row; talk mode keeps its own over the whole screen
  const slot = useOfficeHeaderSlot();
  if (!on) return <>{children}</>;
  const controls = settings.readAloud ? <><SpeakEveryoneButton /><TalkButton talk={talk} /></> : null;
  const shown = followWorkspace || workspace !== null
    ? rows.filter(({ machine, entry }) => machine.id === workspace?.machineId && entry.pane.workspace_id === workspace.id)
    : rows;
  const desks = seatRows(shown);
  const groupOf = (row: AgentRow): AgentGroup => row.machine.state === "connected" ? agentGroup(status(row)) : "idle";
  const places = openWorkspaces(machines, rows, groupOf, workspace, followWorkspace, onSelect, setFilter);
  if (!followWorkspace) places.unshift({ key: "all", label: t("All workspaces"), note: "", current: workspace === null, onOpen: () => setFilter(null) });
  // the rows the desks put by hand reach, half rows too
  const rowsUsed = Math.max(0, ...desks.map(({ lead }) => { const seat = seats[keyOf(lead)]; return seat === undefined ? 0 : Math.round(seat[1] * 2) / 2 + 1; }));
  // the rows desks were put on count, so a desk on a new row under the others shows whole; when no scale shows them all,
  // the desks keep to the rows the office shows, each put-by-hand desk at the free cell nearest its own
  const seated = deskPlan(width, desks.length, true, room ?? undefined, rowsUsed);
  const plan = seated.fits ? seated : deskPlan(width, desks.length, true, room ?? undefined);
  // the grid takes every row of floor the office shows, half a row too, but the strip the sidebar's foot lies over
  const gridRows = Math.max(plan.rows, Math.floor((2 * (given - foot - plan.top - 4)) / plan.cellH) / 2);
  const cells = seatDesks(desks.map(({ lead }) => keyOf(lead)), plan, width, seats, drag?.key, Math.max(gridRows, seated.fits ? rowsUsed : 0));
  // the desks' rows (the one a dragged desk left too) and the foot's room under them at least; more when the section has
  // more to give, the floor reaching its bottom
  const lastRow = Math.max(drag?.lastRow ?? 0, ...[...cells.values()].map(plan.row));
  const needed = (desks.length === 0 ? plan.horizon + 48 : plan.top + Math.round(lastRow * plan.cellH) + plan.cellH + 4) + foot;
  const height = Math.max(needed, given);
  const board = shown.map((row) => ({ name: title(row), status: groupOf(row), changedAt: row.entry.pane.changed_at, helper: row.entry.pane.parent_pane_id !== undefined }));
  const load = desks.reduce((n, { interns }) => n + interns.filter((row) => groupOf(row) === "working").length, 0);
  const needYou = board.filter((agent) => agent.status === "blocked").length;
  // talk mode lays it over the whole screen, out of the sidebar and out of reach of its transform (a phone's drawer),
  // as a modal: the drawer's swipe (lib/edgeSwipe.ts) and the app's shortcuts leave it alone (talk.tsx)
  const drawn = <div ref={surface} className={`fork-office${talk.open ? " is-talking" : ""}`} role={talk.open ? "dialog" : "group"} aria-modal={talk.open || undefined}
    tabIndex={talk.open ? -1 : undefined} aria-label={t("Pixel office")} style={talk.open ? undefined : { height: needed }}>
    <TalkContext.Provider value={talk}>
    <OfficeRoom width={width} height={height} minute={minute} room={plan.wall} needYou={needYou} load={load}
      shipped={board.filter((agent) => agent.status === "done").length} needYouWord={t("Needs you").toUpperCase()} />
    <OfficeBoard width={width} room={plan.wall} office={height} agents={board} load={load} now={minute} rest={workspace?.label === undefined ? undefined : { place: workspace.label, merged }}
      places={places.length === 0 ? undefined : places} />
    {desks.length === 0
      ? <p className="fork-office-empty" style={{ top: plan.horizon + 12 }}>{t(workspace !== null || followWorkspace ? "No agents in this workspace" : "No agents running")}</p>
      : <ul className="fork-office-floor">
        {desks.map(({ lead, interns }) => {
          const key = keyOf(lead), held = drag?.key === key;
          return <Seat key={key} row={lead} interns={interns} plan={plan} at={held ? drag.at : plan.at(cells.get(key) ?? 0)} title={title} groupOf={groupOf} now={minute}
            selectedPane={selected} onSelect={onSelect} onMenu={onMenu} dragging={held} onDrag={{
              // every desk is pinned where it stands first, so a drag never shuffles the others
              start: (from) => {
                const box = office.current?.getBoundingClientRect(), k = cells.get(key);
                if (box === undefined || k === undefined) return;
                const [x, y] = plan.at(k);
                setSeats({ ...seats, ...Object.fromEntries([...cells].map(([other, cell]) => [other, seatAt(plan, width, plan.at(cell))])) }, false);
                setDrag({ key, grab: [from.x - box.left - x, from.y - box.top - y], at: [x, y], lastRow, cell: k });
              },
              move: (to) => setDrag((was) => was === null ? null : { ...was, at: dropAt(office.current, was, to, plan, width, height) }),
              // onto the half step nearest where it was let go, a new row under the last one too; on another desk's spot the
              // two swap, else it takes the free spot nearest. Kept for this device; agents that are gone lose theirs
              drop: (to) => {
                if (drag === null) return;
                // a new row, or half of one, only when the desks can still shrink to show it: else the bottom row's desk swaps
                const reach = dropRows(width, desks.length, room ?? undefined, rowsUsed, lastRow);
                const { spot, swap: there } = dropSpot(plan, dropAt(office.current, drag, to, plan, width, height), cells, drag.cell, plan.spots(Math.max(gridRows, reach)));
                const known = new Set(rows.map(keyOf));
                const moved = { ...seats, [key]: seatAt(plan, width, plan.at(spot)), ...(there === undefined ? {} : { [there]: seatAt(plan, width, plan.at(drag.cell)) }) };
                const next = Object.fromEntries(Object.entries(moved).filter(([other]) => known.has(other)));
                setSeats(next, true);
                setDrag(null);
              },
              cancel: () => setDrag(null),
            }} />;
        })}
      </ul>}
    </TalkContext.Provider>
    {controls !== null && (slot !== null && !talk.open ? createPortal(controls, slot) : <div className="fork-office-controls">{controls}</div>)}
    {talk.open && talk.note !== null && <p className="fork-office-talk-note" role="status">{talk.note}</p>}
    {talk.open && <TalkUnsent talk={talk} />}
  </div>;
  return talk.open ? createPortal(drawn, document.body) : drawn;
}

/**
 * The open workspaces of every connected PC, for the board's list: what their agents are doing, the one the office shows,
 * and the pane each opens on, as a workspace's row in the sidebar picks it (Sidebar.tsx's currentPane).
 */
function openWorkspaces(machines: readonly Machine[], rows: readonly AgentRow[], groupOf: (row: AgentRow) => AgentGroup,
  shown: OfficeWorkspace | null, follow: boolean, onSelect: OfficeProps["onSelect"], onFilter: (workspace: OfficeWorkspace) => void): BoardPlace[] {
  return machines.flatMap((machine) => {
    const snapshot = follow && machine.state !== "connected" ? null : machine.snapshot;
    if (!snapshot) return [];
    return snapshot.workspaces.flatMap((workspace) => {
      const panes = snapshot.panes.filter((pane) => pane.workspace_id === workspace.workspace_id);
      const pick = (id: string | null | undefined) => id ? panes.find((pane) => pane.pane_id === id) : undefined;
      const pane = pick(lastViewedPane("workspace", machine.id, workspace.workspace_id))
        ?? pick(snapshot.layouts?.find((layout) => layout.tab_id === workspace.active_tab_id)?.focused_pane_id)
        ?? panes.find((candidate) => candidate.focused) ?? panes[0];
      if (follow && pane === undefined) return [];
      const groups = rows.filter((row) => row.machine.id === machine.id && row.entry.pane.workspace_id === workspace.workspace_id).map(groupOf);
      const count = (group: AgentGroup): number => groups.filter((each) => each === group).length;
      const needs = count("blocked"), working = count("working"), done = count("done");
      const note = needs ? `${needs} NEED${needs > 1 ? "" : "S"} YOU` : working ? `${working} WORKING` : done ? `${done} DONE` : "";
      const place = { machineId: machine.id, id: workspace.workspace_id, label: workspace.label };
      return [{ key: sidebarPinKey(place.machineId, place.id), label: workspace.label, note, current: sameWorkspace(place, shown),
        onOpen: () => { if (!follow) onFilter(place); else if (pane !== undefined) onSelect(machine.id, pane.pane_id); } }];
    });
  });
}

/** a dragged desk's top left corner, under the pointer where it took the desk, kept on the floor */
function dropAt(office: HTMLElement | null, { grab }: Drag, to: { x: number; y: number }, plan: DeskPlan, width: number, height: number): [number, number] {
  const box = office?.getBoundingClientRect() ?? { left: 0, top: 0 };
  const x = to.x - box.left - grab[0], y = to.y - box.top - grab[1];
  return [Math.max(0, Math.min(width - plan.petW, x)), Math.max(plan.top, Math.min(height - plan.cellH, y))];
}

/** the selected pane's workspace, and its name for the board */
function selectedWorkspace(machines: readonly Machine[], { machineId, paneId }: OfficeProps["selected"]): OfficeWorkspace | null {
  const machine = machines.find((candidate) => candidate.id === machineId);
  const pane = machine?.snapshot?.panes.find((candidate) => candidate.pane_id === paneId);
  if (pane === undefined) return null;
  const label = machine?.snapshot?.workspaces.find((candidate) => candidate.workspace_id === pane.workspace_id)?.label;
  return { machineId, id: pane.workspace_id, label };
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
  onMenu: OfficeProps["onMenu"];
  dragging: boolean;
  onDrag: NonNullable<PressActions["onDrag"]>;
}

function Seat({ row, interns, plan, at, title, groupOf, now, selectedPane, onSelect, onMenu, dragging, onDrag }: SeatProps) {
  const t = useT();
  const { machine, entry } = row;
  const selected = machine.id === selectedPane.machineId && entry.pane.pane_id === selectedPane.paneId;
  const online = machine.state === "connected";
  const known = usePaneBranch(machine.id, entry.pane.workspace_id);
  const branch = known === DETACHED ? null : known;
  const group = groupOf(row);
  const name = title(row);
  const ago = entry.pane.changed_at === undefined || plan.cellW < 90 ? null : since(now - entry.pane.changed_at);
  const speaks = useSpeaksReplies(keyOf(row)), speaking = useSpeaking(keyOf(row)), spoke = useSpokeDone(keyOf(row), online && group === "done");
  const talk = useTalk(), aim = (at: AgentRow): TalkTarget => ({ key: keyOf(at), machineId: at.machine.id, paneId: at.entry.pane.pane_id });
  const listening = talk?.listening === keyOf(row), heard = talk?.heard?.key === keyOf(row) ? talk.heard.text : null;
  const statusWords: Record<AgentGroup, string> = { blocked: t("Needs you"), working: t("Working|office"), done: t("Done"), idle: t("Ready") };
  const words = [name, online ? statusWords[group] : t("Offline"), branch, internsWord(interns.length, t), listening ? t("Listening") : speaking ? t("Speaking") : speaks ? t("Speaks replies") : null].filter(Boolean);
  const pets: Intern[] = interns.map((intern) => ({
    key: keyOf(intern), species: speciesOf(intern.entry.canonicalAgent ?? intern.entry.pane.agent), mood: moodOf(groupOf(intern)),
    label: `${title(intern)} · ${online ? statusWords[groupOf(intern)] : t("Offline")}`, selected: intern.machine.id === selectedPane.machineId && intern.entry.pane.pane_id === selectedPane.paneId,
    onSelect: talk === null ? () => onSelect(intern.machine.id, intern.entry.pane.pane_id) : () => talk.tap(aim(intern)),
    listening: talk?.listening === keyOf(intern), heard: talk?.heard?.key === keyOf(intern) ? talk.heard.text : null,
    onMenu: (anchor, point) => onMenu(intern, anchor, point),
  }));
  return <OfficeDesk plan={plan} at={at} species={speciesOf(entry.canonicalAgent ?? entry.pane.agent)} mood={moodOf(spoke ? "idle" : group)} done={online && group === "done" && !spoke}
    plate={selected ? "selected" : online && group === "blocked" ? "blocked" : "plain"} name={ago === null ? name : `${name} · ${ago}`} branch={branch} speaks={speaks} speaking={speaking} listening={listening} heard={heard}
    interns={pets} online={online} selected={selected} label={words.join(" · ")} tooltip={words.join("\n")}
    data={{ machine: machine.id, pane: entry.pane.pane_id, state: online ? group : undefined }} onSelect={talk === null ? () => onSelect(machine.id, entry.pane.pane_id) : () => talk.tap(aim(row))}
    press={{ onMenu: (anchor, point) => onMenu(row, anchor, point), onDrag: online ? onDrag : undefined }} dragging={dragging} />;
}

const internsWord = (count: number, t: Translate): string | null => count === 0 ? null : count === 1 ? t("1 sub-agent") : t("{count} sub-agents", { count });

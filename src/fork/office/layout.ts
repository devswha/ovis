/*
 * Where Pixel HQ puts its desks and what its board says (mods/company-agents/main.js, MIT, see THIRD_PARTY_NOTICES.md),
 * as pure functions: Office.tsx draws them, the tests read them.
 */
import { yHorizon } from "./scene.ts";

/** the office's height Pixel HQ lays its desks out for, the sidebar's default: the wall takes 30% of it */
export const OFFICE_HEIGHT = 640;
export const HORIZON = yHorizon(OFFICE_HEIGHT);
/** the shortest office a wall is laid out for: the board still fits under its windows (scene.ts) */
const LEAST_WALL = 440;
/** duck.js's pet: 250 units of body behind 118 of room to its left, 240 tall */
export const petWidth = (height: number): number => Math.round((height * 368) / 240);
/** the board's line and the width of one of its letters, the mono 9px of office.css's .fork-office-board-text */
export const BOARD_LINE = 12;
export const BOARD_CHAR = 5.46;
export const PET_CENTER = (118 + 125) / 368;

export interface DeskPlan {
  /** the desks' scale, 1 down to 0.42 */
  scale: number;
  pet: number;
  petW: number;
  cellW: number;
  cellH: number;
  cols: number;
  /** the office's height for that many desks: the floor holds their rows, every desk shows */
  height: number;
  /** whether every desk, and every row in use, fits what the office shows at one of the scales */
  fits: boolean;
  /** the grid: as many rows as fit what the office shows, more when the desks need them; the desks' top */
  rows: number;
  top: number;
  /** the height the wall is laid out for (scene.ts's room): Pixel HQ's wall is 30% of the office it shows */
  wall: number;
  horizon: number;
  /** a nameplate's width, wider than its desk: it hangs out over both sides */
  plateW: number;
  /**
   * the spots a desk can stand at are half a cell apart, across and down: `across` of them a row, 2 × cols - 1, so a desk
   * (two half cells by two) never hangs out of the office. Spot k's top left corner, on whole pixels
   */
  across: number;
  at(k: number): [number, number];
  /** spot k's row of desks, half rows too */
  row(k: number): number;
  /** how many spots `rows` rows of floor hold, a half row too */
  spots(rows: number): number;
}

const SCALES = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.42];

/**
 * The more desks, the smaller they get (never below 0.42), until all of them fit in `room`, the height the office has to
 * show (Pixel HQ's 640 at most), and so do `rowsUsed` rows, as many as the desks put by hand reach; past that the floor grows.
 */
export function deskPlan(width: number, desks: number, withBranch: boolean, room = OFFICE_HEIGHT, rowsUsed = 0): DeskPlan {
  const shows = Math.min(room, OFFICE_HEIGHT), wall = Math.max(LEAST_WALL, shows), horizon = yHorizon(wall), FIELD_TOP = horizon + 20;
  const plan = (scale: number) => {
    const pet = Math.round(46 * scale), petW = petWidth(pet), cellW = Math.max(petW + Math.round(24 * scale), 76);
    const cellH = pet + Math.round(28 * scale) + 26 + (withBranch ? 15 : 0);
    const floor = Math.floor((2 * (shows - FIELD_TOP - 4)) / cellH) / 2;
    return { scale, pet, petW, cellW, cellH, cols: Math.max(1, Math.floor((width - 8) / cellW)), rows: Math.max(1, Math.floor(floor)), floor };
  };
  const plans = SCALES.map(plan);
  // the rows desks were put on by hand count too, half rows as well, so a desk put on a new row under the others shows whole
  const fitting = plans.find((p) => p.cols * p.rows >= desks && p.floor >= rowsUsed), pick = fitting ?? plans.at(-1)!;
  const { scale, pet, petW, cellW, cellH, cols } = pick, rows = Math.max(pick.rows, Math.ceil(desks / cols));
  const kk = (v: number): number => Math.round(v * scale);
  const plateW = Math.max(petW + 22, cellW - 4), overhang = Math.ceil((plateW - petW) / 2) + 2, across = 2 * cols - 1;
  // room for the cubicle panels and the nameplate either side, so an edge desk shows them whole
  const xs = Array.from({ length: across }, (_, i) => Math.round(Math.max(kk(10), overhang, Math.min(width - petW - Math.max(kk(12), overhang), (i / 2 + 0.5) * (width / cols) - petW / 2))));
  return {
    scale, pet, petW, cellW, cellH, cols, rows, fits: fitting !== undefined, top: FIELD_TOP, plateW, wall, horizon, across,
    height: FIELD_TOP + Math.max(1, Math.ceil(desks / cols)) * cellH + 4,
    at: (k) => [xs[k % across]!, FIELD_TOP + Math.round((Math.floor(k / across) * cellH) / 2)],
    row: (k) => Math.floor(k / across) / 2,
    spots: (n) => across * (2 * n - 1),
  };
}

/** where a desk was put by hand: its middle as a share of the office's width, and its row, as rows of desks */
export type Seat = readonly [number, number];

/**
 * main.js's desktop grid, on half steps: each desk at a spot (DeskPlan's at), none over another's. A desk put by hand takes
 * the free spot nearest where it was put; the others fill the free whole cells left to right, top to bottom, in their order.
 * `held` is the desk being dragged: it has no spot. `rows` is the grid's: every row of floor the office shows, and the rows
 * desks were put on when they show too.
 */
export function seatDesks(keys: readonly string[], plan: DeskPlan, width: number, seats: Readonly<Record<string, Seat>>, held?: string, rows = plan.rows): Map<string, number> {
  const grid = Math.max(plan.rows, rows), spots = plan.spots(grid);
  const taken = new Set<number>(), spotOf = new Map<string, number>();
  const claim = (key: string, k: number): void => { taken.add(k); spotOf.set(key, k); };
  // the seats on the grid's rows first, so one on a row it does not show takes what is left and moves no other desk
  const onGrid = (seat: Seat): boolean => Math.round(seat[1] * 2) <= 2 * grid - 2;
  for (const inside of [true, false]) for (const key of keys) {
    const seat = seats[key];
    if (seat === undefined || key === held || onGrid(seat) !== inside) continue;
    const k = nearestCell(plan, seatPoint(plan, width, seat), taken, spots);
    if (k >= 0) claim(key, k);
  }
  // the n-th whole cell's spot
  const cell = (n: number): number => 2 * Math.floor(n / plan.cols) * plan.across + 2 * (n % plan.cols);
  let next = 0;
  for (const key of keys) {
    if (spotOf.has(key) || key === held) continue;
    while (blocked(plan, taken, cell(next))) next++;
    claim(key, cell(next));
  }
  return spotOf;
}

/** whether a desk at spot k would meet one at a `taken` spot: they meet less than a whole cell apart, across and down */
function blocked({ across }: DeskPlan, taken: ReadonlySet<number>, k: number): boolean {
  if (taken.size === 0) return false;
  const i = k % across, j = Math.floor(k / across);
  for (let y = Math.max(0, j - 1); y <= j + 1; y++) for (let x = Math.max(0, i - 1); x <= Math.min(across - 1, i + 1); x++) if (taken.has(y * across + x)) return true;
  return false;
}

/** the top left corner a seat stands for */
export function seatPoint(plan: DeskPlan, width: number, [x, row]: Seat): [number, number] {
  return [x * width - plan.petW / 2, plan.top + row * plan.cellH];
}

/** the seat of a desk whose top left corner is at [x, y] */
export function seatAt(plan: DeskPlan, width: number, [x, y]: readonly [number, number]): Seat {
  return [(x + plan.petW / 2) / Math.max(1, width), (y - plan.top) / plan.cellH];
}

/**
 * The free spot nearest [x, y], among the first `spots`, none of whose desk meets one at a `taken` spot; -1 when none is.
 * It runs for every desk put by hand on each move of a drag: rows farther than the nearest free spot so far are skipped.
 */
export function nearestCell(plan: DeskPlan, [x, y]: readonly [number, number], taken: ReadonlySet<number>, spots: number): number {
  let best = -1, far = Infinity;
  for (let row = 0; row * plan.across < spots; row++) {
    const top = plan.at(row * plan.across)[1], dy = (top - y) ** 2;
    if (dy >= far) { if (top > y) break; continue; }
    for (let k = row * plan.across; k < Math.min(spots, (row + 1) * plan.across); k++) {
      const d = (plan.at(k)[0] - x) ** 2 + dy;
      if (d < far && !blocked(plan, taken, k)) { far = d; best = k; }
    }
  }
  return best;
}

/**
 * The rows of floor a dragged desk can be let go on, `lastRow` being the lowest desk's: a new row under it when the desks can
 * still shrink to show it, else half a row when they can, else none. `room` and `rowsUsed` are deskPlan's.
 */
export function dropRows(width: number, desks: number, room: number | undefined, rowsUsed: number, lastRow: number): number {
  return [lastRow + 2, lastRow + 1.5].find((rows) => deskPlan(width, desks, true, room, Math.max(rowsUsed, rows)).fits) ?? lastRow + 1;
}

/**
 * Where a dragged desk let go at [x, y] goes, `cells` being the other desks' spots and `from` the one it left: on another
 * desk's spot the two swap; else the free spot nearest, `from` when none is.
 */
export function dropSpot(plan: DeskPlan, at: readonly [number, number], cells: ReadonlyMap<string, number>, from: number, spots: number): { spot: number; swap?: string } {
  const k = nearestCell(plan, at, new Set(), spots);
  const swap = [...cells].find(([, cell]) => cell === k)?.[0];
  if (swap !== undefined) return { spot: k, swap };
  const free = nearestCell(plan, at, new Set(cells.values()), spots);
  return { spot: free < 0 ? from : free };
}

/** main.js's duration(): how long ago, in the nameplate */
export function since(ms: number): string {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

/** `helper`: a sub-agent, which the board names when it needs you but never when it finishes (its lead's news is enough) */
export interface BoardAgent { name: string; status: "blocked" | "done" | string; changedAt?: number; helper?: boolean }

/** what the board rests on: the workspace the office shows and, when known, how many of its pull requests merged today */
export interface BoardRest { place: string; merged?: number }

/**
 * main.js's wallBoard() panels, from what Ovis knows: who needs you, red; else the news, the last three agents that
 * finished and when and the sub-agents at work, between which the board shows what it rests on. Resting, it holds still:
 * the workspace's name, and its pull requests merged today at its right end; an office of every workspace says ALL QUIET.
 * Each panel is a run of 250 ms frames: a short one holds 3 s, a long one scrolls by. `still` is what the board shows
 * without motion: the first panel, in a short form when it does not fit. `lines` are the panels whole, for its tooltip,
 * its label and its open state.
 */
export function boardFrames(agents: readonly BoardAgent[], load: number, width: number, now: number, rest?: BoardRest): { needs: boolean; frames: string[]; still: string; lines: string[] } {
  const ago = (at: number): string => { const m = Math.max(0, Math.round((now - at) / 60000)); return m < 1 ? "NOW" : m < 60 ? `${m}M` : `${Math.floor(m / 60)}H`; };
  const upper = (name: string): string => name.replace(/\s+/g, " ").trim().toUpperCase();
  const fit = Math.max(8, Math.floor((width - 2) / BOARD_CHAR));
  const blocked = agents.filter((a) => a.status === "blocked");
  const needs = blocked.length > 0;
  const shipped = agents.filter((a) => a.status === "done" && !a.helper && a.changedAt !== undefined && now - a.changedAt < 6 * 3600000)
    .sort((a, b) => b.changedAt! - a.changedAt!).slice(0, 3);
  const news = [...shipped.map((a) => `${upper(a.name)} SHIPPED ${ago(a.changedAt!)}`), ...(load ? [`${load} HELPER${load > 1 ? "S" : ""} AT WORK`] : [])];
  // the name at the left, the count at the right; a name too long for both gives way
  const count = rest?.merged === undefined ? "" : `${rest.merged} PR${rest.merged === 1 ? "" : "S"} SHIPPED`;
  const place = rest === undefined ? "" : upper(rest.place);
  const resting = place === "" ? null : count === "" ? place : place.slice(0, Math.max(0, fit - count.length - 1)).padEnd(fit - count.length) + count;
  const restLine = place === "" ? null : [place, count].filter(Boolean).join(" · ");
  const panels: { text: string; line: string }[] = needs
    ? [{ text: `! ${[...new Set(blocked.map((a) => upper(a.name)))].filter(Boolean).join(", ") || blocked.length} NEED${blocked.length > 1 ? "" : "S"} YOU`, line: "" }]
    : [...(resting !== null ? [{ text: resting, line: restLine! }] : news.length === 0 ? [{ text: "ALL QUIET", line: "ALL QUIET" }] : []), ...news.map((text) => ({ text, line: text }))];
  for (const panel of panels) if (panel.line === "") panel.line = panel.text;
  const frames: string[] = [];
  for (const { text } of panels) {
    if (text.length <= fit) { frames.push(...Array<string>(12).fill(text)); continue; }
    frames.push(...Array<string>(6).fill(text.slice(0, fit)));
    for (let i = 1; i <= text.length - fit; i++) frames.push(text.slice(i, i + fit));
    frames.push(...Array<string>(6).fill(text.slice(text.length - fit)));
  }
  const first = panels[0]!.text;
  const short = needs ? `! ${blocked.length} NEED${blocked.length > 1 ? "" : "S"} YOU` : first;
  return { needs, frames: frames.slice(0, 240), still: (first.length <= fit ? first : short).slice(0, fit), lines: panels.map((panel) => panel.line) };
}

/*
 * Where Pixel HQ puts its desks and what its board says (mods/company-agents/main.js, MIT, see THIRD_PARTY_NOTICES.md),
 * as pure functions: Office.tsx draws them, the tests read them.
 */
import { yHorizon } from "./scene.ts";

/** the office's height Pixel HQ lays its desks out for, the sidebar's default: the wall takes 30% of it */
export const OFFICE_HEIGHT = 640;
export const HORIZON = yHorizon(OFFICE_HEIGHT);
const FIELD_TOP = HORIZON + 20;
/** duck.js's pet: 250 units of body behind 118 of room to its left, 240 tall */
export const petWidth = (height: number): number => Math.round((height * 368) / 240);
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
  /** the top left corner of the k-th desk, row by row */
  at(k: number): [number, number];
}

const SCALES = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.42];

/** The more desks, the smaller they get (never below 0.42), until all of them fit; past that the floor grows. */
export function deskPlan(width: number, desks: number, withBranch: boolean): DeskPlan {
  const plan = (scale: number) => {
    const pet = Math.round(46 * scale), petW = petWidth(pet), cellW = Math.max(petW + Math.round(24 * scale), 76);
    const cellH = pet + Math.round(28 * scale) + 26 + (withBranch ? 15 : 0);
    return { scale, pet, petW, cellW, cellH, cols: Math.max(1, Math.floor((width - 8) / cellW)), rows: Math.max(1, Math.floor((OFFICE_HEIGHT - FIELD_TOP - 4) / cellH)) };
  };
  const plans = SCALES.map(plan);
  const pick = plans.find((p) => p.cols * p.rows >= desks) ?? plans.at(-1)!;
  const { scale, pet, petW, cellW, cellH, cols } = pick;
  const kk = (v: number): number => Math.round(v * scale);
  return {
    scale, pet, petW, cellW, cellH, cols,
    height: FIELD_TOP + Math.max(1, Math.ceil(desks / cols)) * cellH + 4,
    // room for the cubicle panels either side, so an edge desk shows them
    at: (k) => [Math.max(kk(10), Math.min(width - petW - kk(12), ((k % cols) + 0.5) * (width / cols) - petW / 2)), FIELD_TOP + Math.floor(k / cols) * cellH],
  };
}

/** main.js's duration(): how long ago, in the nameplate */
export function since(ms: number): string {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

export interface BoardAgent { name: string; status: "blocked" | "done" | string; changedAt?: number }

/**
 * main.js's wallBoard() panels, from what Ovis knows: who needs you, else the last three agents that finished and
 * when, and the sub-agents at work. Each is a run of 250 ms frames: a short one holds 3 s, a long one scrolls by.
 * `still` is what the board shows without motion: the first panel, in a short form when it does not fit. `lines` are
 * the panels whole, for its tooltip, its label and its open state.
 */
export function boardFrames(agents: readonly BoardAgent[], load: number, width: number, now: number): { needs: boolean; frames: string[]; still: string; lines: string[] } {
  const ago = (at: number): string => { const m = Math.max(0, Math.round((now - at) / 60000)); return m < 1 ? "NOW" : m < 60 ? `${m}M` : `${Math.floor(m / 60)}H`; };
  const upper = (name: string): string => name.replace(/\s+/g, " ").trim().toUpperCase();
  const blocked = agents.filter((a) => a.status === "blocked");
  const needs = blocked.length > 0;
  const shipped = agents.filter((a) => a.status === "done" && a.changedAt !== undefined && now - a.changedAt < 6 * 3600000)
    .sort((a, b) => b.changedAt! - a.changedAt!).slice(0, 3);
  const panels = needs
    ? [`! ${[...new Set(blocked.map((a) => upper(a.name)))].filter(Boolean).join(", ") || blocked.length} NEED${blocked.length > 1 ? "" : "S"} YOU`]
    : [...shipped.map((a) => `${upper(a.name)} SHIPPED ${ago(a.changedAt!)}`), ...(load ? [`${load} HELPER${load > 1 ? "S" : ""} AT WORK`] : [])];
  const fit = Math.max(8, Math.floor((width - 2) / 4.55));
  const frames: string[] = [];
  for (const text of panels) {
    if (text.length <= fit) { frames.push(...Array<string>(12).fill(text)); continue; }
    frames.push(...Array<string>(6).fill(text.slice(0, fit)));
    for (let i = 1; i <= text.length - fit; i++) frames.push(text.slice(i, i + fit));
    frames.push(...Array<string>(6).fill(text.slice(text.length - fit)));
  }
  const short = needs ? `! ${blocked.length} NEED${blocked.length > 1 ? "" : "S"} YOU` : shipped[0] ? `${shipped.length} SHIPPED ${ago(shipped[0].changedAt!)}` : panels[0] ?? "";
  const first = panels[0] ?? "";
  return { needs, frames: frames.slice(0, 240), still: (first.length <= fit ? first : short).slice(0, fit), lines: panels };
}

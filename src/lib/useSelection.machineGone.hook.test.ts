import { afterEach, beforeEach, expect, it, spyOn } from "bun:test";
import { act, createElement, useRef } from "react";
import type { Machine } from "../../shared/machines.ts";
import type { AppLink, CreateDraft, LinkNote } from "./deepLink.ts";
import { openPage, type Page } from "./page.fixture.ts";
import { useMachineGone, WINDOW_PC_BACK_MS } from "./useSelection.ts";

const local: Machine = { id: "local", name: "This PC", kind: "local", enabled: true, state: "connected", error: null, snapshot: null };
const windowPc: Machine = { id: "account-desk", name: "Desk", kind: "relay", enabled: true, state: "connected", error: null, snapshot: null, view_only: true, own_window_drives: true };
const pairedPc: Machine = { id: "paired-desk", name: "Desk", kind: "relay", enabled: true, state: "connected", error: null, snapshot: null };

let page: Page;
let hidden = false;
let picked: string[];
let notes: (LinkNote | "copied" | null)[];
let rosters = 0;
const backTimers: (() => void)[] = [];
let timers: ReturnType<typeof spyOn>;

beforeEach(() => {
  page = openPage();
  hidden = false;
  picked = [];
  notes = [];
  rosters = 0;
  backTimers.length = 0;
  const doc = page.window.document;
  Object.defineProperty(doc, "visibilityState", { configurable: true, get: () => hidden ? "hidden" : "visible" });
  // the wait for a window's PC to come back runs when the test says; every other timer runs as it would
  const original = globalThis.setTimeout;
  timers = spyOn(globalThis, "setTimeout").mockImplementation(((callback: () => void, ms?: number, ...rest: unknown[]) => {
    if (ms === undefined || ms <= WINDOW_PC_BACK_MS - 1000 || ms > WINDOW_PC_BACK_MS) return original(callback, ms, ...rest);
    backTimers.push(callback);
    return original(() => {}, 0);
  }) as typeof setTimeout);
});
afterEach(async () => {
  timers.mockRestore();
  await page.close();
});

function Probe({ machines, selected, tick }: { machines: Machine[]; selected: string; tick: number }) {
  const pendingLink = useRef<AppLink | null>(null);
  const pendingFile = useRef<string | null>(null);
  const pendingCreate = useRef<CreateDraft | null>(null);
  const selectedMachineRef = useRef(selected);
  const linkSince = useRef(0);
  const selectionSince = useRef(0);
  const rosterSeq = useRef(0);
  rosterSeq.current = tick;
  const selectTargetRef = useRef((machineId: string) => { picked.push(machineId); });
  useMachineGone({ machines, pendingLink, pendingFile, pendingCreate, selectedMachineRef, linkSince, selectionSince, rosterSeq,
    setLinkLanded: () => {}, setHeaderNote: (note) => { notes.push(typeof note === "function" ? null : note); }, selectTargetRef, rosterTick: tick, linkTick: 0 });
  return null;
}

const roster = (machines: Machine[], selected: string) => page.render(createElement(Probe, { machines, selected, tick: ++rosters }));
const show = (next: boolean) => act(async () => {
  hidden = !next;
  page.window.document.dispatchEvent(new page.window.Event("visibilitychange"));
});

it("keeps the pane of a PC the window opened selected while that PC is away, and it shows again under the same id", async () => {
  await roster([local, windowPc], windowPc.id);
  await show(false);
  // the window was away long enough for its server to drop the PC (desktopPcs.ts AWAY_KEEP_MS)
  await roster([local], windowPc.id);
  await show(true);
  expect([picked, notes]).toEqual([[], []]);
  await roster([local, windowPc], windowPc.id);
  await act(async () => { for (const back of backTimers) back(); });
  expect([picked, notes]).toEqual([[], []]);
});

it("moves to this PC with the missing-PC note when the window's PC is not back in time once the page shows", async () => {
  await roster([local, windowPc], windowPc.id);
  await roster([local], windowPc.id);
  expect(picked).toEqual([]);
  await act(async () => { backTimers.at(-1)?.(); });
  expect([picked, notes]).toEqual([["local"], ["machine-missing"]]);
});

it("moves to this PC at once when a PC this window did not open leaves the roster", async () => {
  await roster([local, pairedPc], pairedPc.id);
  await roster([local], pairedPc.id);
  expect([picked, notes]).toEqual([["local"], ["machine-missing"]]);
});

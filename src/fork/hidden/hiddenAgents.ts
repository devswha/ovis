import { useEffect, useMemo, useSyncExternalStore } from "react";
import { onlyHidden, withoutHidden } from "../../../shared/fork/pane.ts";
import type { Machine } from "../../../shared/machines.ts";
import type { SessionSnapshot } from "../../../shared/protocol.ts";

/**
 * Hidden terminals (`ovis.view=hidden` → `ovis_hidden`, shared/fork/core-terminals.ts; they alert like any agent) reach the browser in every snapshot, in a workspace of
 * their own, and every reader but the Hidden agents section sees the roster without them (`useHiddenLens`). Selecting one
 * (any way) keeps just it in the roster the thread view reads while it is the selected pane; `useListedMachines` keeps it out of every list.
 */
interface Held { machineId: string; paneId: string }

let held: Held | null = null;
const listeners = new Set<() => void>();
const hold = (next: Held | null): void => {
  if (held?.machineId === next?.machineId && held?.paneId === next?.paneId) return;
  held = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void): (() => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** herdr-core's PCs, as the roster last said: only their agents can be hidden (server/fork/pane-view.ts); herdr has no labels */
let corePcs: ReadonlySet<string> = new Set();
export const hidesOn = (machineId: string): boolean => corePcs.has(machineId);
/** A hidden pane is let go of even while selected, so it leaves the roster as a closed one does. */
export const releaseHeld = (machineId: string, paneId: string): void => { if (held?.machineId === machineId && held.paneId === paneId) hold(null); };

const mapSnapshots = (machines: readonly Machine[], map: (machine: Machine & { snapshot: NonNullable<Machine["snapshot"]> }) => NonNullable<Machine["snapshot"]>): Machine[] => {
  const next = machines.map((machine) => {
    if (machine.snapshot === null) return machine;
    const snapshot = map(machine as Machine & { snapshot: NonNullable<Machine["snapshot"]> });
    return snapshot === machine.snapshot ? machine : { ...machine, snapshot };
  });
  return next.every((machine, at) => machine === machines[at]) ? machines as Machine[] : next;
};

/** The roster as every reader but the Hidden agents section sees it. */
export function shownMachines(machines: readonly Machine[], keep: Held | null = null): Machine[] {
  return mapSnapshots(machines, (machine) => withoutHidden(machine.snapshot, keep?.machineId === machine.id ? keep.paneId : null));
}

/** A PC's own session read as the roster shows it, so a selection confirming its pane against it lets go of a pane just hidden. */
export const shownSession = <T extends SessionSnapshot>(machineId: string, snapshot: T): T => withoutHidden(snapshot, held?.machineId === machineId ? held.paneId : null);

/** Hidden agents on the PCs shown in the sidebar, never on a hidden PC. */
export function hiddenMachines(all: readonly Machine[], shown: readonly Machine[]): Machine[] {
  const ids = new Set(shown.map((machine) => machine.id));
  return mapSnapshots(all.filter((machine) => ids.has(machine.id)), (machine) => onlyHidden(machine.snapshot));
}

/** The roster the app reads: no hidden agent, except the one open from Hidden agents. */
export function useHiddenLens(all: Machine[]): Machine[] {
  const keep = useSyncExternalStore(subscribe, () => held, () => null);
  useEffect(() => { corePcs = new Set(all.filter((machine) => (machine.runtime ?? machine.herdr?.runtime) === "herdr-core").map((machine) => machine.id)); }, [all]);
  return useMemo(() => shownMachines(all, keep), [all, keep]);
}

/** The roster the lists read: the thread view may have a hidden agent open (`useHiddenLens`), no list shows it. */
export function useListedMachines<T extends Machine>(machines: T[]): T[] {
  return useMemo(() => shownMachines(machines) as T[], [machines]);
}

/** The pane a selection picks joins the roster the thread view reads before the selection lands (a no-op for a pane that is no hidden one), so the Hidden agents section, a notification or a link opens a hidden agent without a blank render. */
export const holdSelected = (machineId: string, paneId: string | null): void => hold(paneId === null ? null : { machineId, paneId });

/** Whatever pane is selected joins that roster too, however the selection came about: a saved one, a link or a notification a fresh page opens on. Moving the selection releases the last. */
export function useHiddenSelection(selectedMachineId: string, selectedPaneId: string | null): void {
  useEffect(() => { holdSelected(selectedMachineId, selectedPaneId); }, [selectedMachineId, selectedPaneId]);
}

import type { HerdrPane } from "../../shared/protocol.ts";

/** Each PC's panes as its last snapshot listed them, for what an alert depends on beyond its own pane state. */
export function forkAlertPanes() {
  const panesOf = new Map<string, readonly HerdrPane[]>();
  return {
    seed(panes: readonly HerdrPane[], machineId: string): void {
      panesOf.set(machineId, panes);
    },
    /** herdr gave a pane a new ID: what is known of it (its parent, its workspace) goes to the new one, for the alert still waiting */
    moved(machineId: string, from: string, to: string, workspaceId?: string): void {
      const panes = panesOf.get(machineId);
      const pane = panes?.find((candidate) => candidate.pane_id === from);
      if (!panes || !pane) return;
      const others = panes.filter((candidate) => candidate.pane_id !== from && candidate.pane_id !== to)
        .map((candidate) => candidate.parent_pane_id === from ? { ...candidate, parent_pane_id: to } : candidate);
      panesOf.set(machineId, [...others, { ...pane, pane_id: to, ...(workspaceId === undefined ? {} : { workspace_id: workspaceId }) }]);
    },
    /** the pane as last seen, for what its alert depends on: whether another agent started it (shared/fork/alerts.ts) */
    pane(machineId: string, paneId: string): Pick<HerdrPane, "parent_pane_id"> | undefined {
      return panesOf.get(machineId)?.find((pane) => pane.pane_id === paneId);
    },
  };
}

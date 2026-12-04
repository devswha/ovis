import { expect, it } from "bun:test";
import { act, createElement } from "react";
import { HIDDEN_WORKSPACE_ID } from "../../../shared/fork/pane.ts";
import type { Machine } from "../../../shared/machines.ts";
import machinesFixture from "../../../site/demo/fixtures/machines.json";
import { openPage } from "../../lib/page.fixture.ts";
import { hiddenMachines, holdSelected, shownMachines, useHiddenLens, useHiddenSelection } from "./hiddenAgents.ts";
const hide = (id: string): Machine[] => {
  const machines: Machine[] = JSON.parse(JSON.stringify(machinesFixture.machines));
  const snapshot = machines[0]!.snapshot!;
  const pane = snapshot.panes.find((candidate) => candidate.pane_id === id);
  // as server/herdr-core/snapshot.ts places it: a workspace of its own, a tab each
  if (pane) {
    const tab_id = `${HIDDEN_WORKSPACE_ID}:${id}`;
    Object.assign(pane, { ovis_hidden: true, workspace_id: HIDDEN_WORKSPACE_ID, tab_id });
    snapshot.workspaces.push({ ...snapshot.workspaces[0]!, workspace_id: HIDDEN_WORKSPACE_ID, pane_count: 1, tab_count: 1 });
    snapshot.tabs.push({ ...snapshot.tabs[0]!, tab_id, workspace_id: HIDDEN_WORKSPACE_ID, pane_count: 1 });
  }
  return machines;
};
const ids = (machines: Machine[]): string[] => machines.flatMap(({ snapshot }) => snapshot?.panes.map((pane) => pane.pane_id) ?? []);

it("lists hidden agents on shown PCs separately from the normal roster", () => {
  const all = hide("w1E:p1");
  const shown = shownMachines(all);
  expect(ids(hiddenMachines(all, shown))).toEqual(["w1E:p1"]);
  expect(ids(hiddenMachines(all, shown.slice(1)))).toEqual([]);
  expect(ids(shown)).not.toContain("w1E:p1");
  expect(ids(shown).length).toBe(ids(hide("none")).length - 1);
});

it("keeps the roster the app reads free of a hidden agent unless it is the one open", () => {
  const all = hide("w1E:p1");
  expect(shownMachines(all)[0]!.snapshot!.panes.map((pane) => pane.pane_id)).not.toContain("w1E:p1");
  expect(shownMachines(all, { machineId: all[0]!.id, paneId: "w1E:p1" })[0]!.snapshot!.panes.map((pane) => pane.pane_id)).toContain("w1E:p1");
  // the lists read that roster through `useListedMachines`, which shows the open one no more than any other
  const open = shownMachines(all, { machineId: all[0]!.id, paneId: "w1E:p1" });
  expect(shownMachines(open)[0]!.snapshot!.panes.map((pane) => pane.pane_id)).not.toContain("w1E:p1");
  const plain = hide("none");
  expect(shownMachines(plain)).toBe(plain);
});

it("admits a hidden agent to the roster the thread view reads once any selection picks it, and drops it when another is picked", async () => {
  const page = openPage();
  const all = hide("w1E:p1");
  let read: Machine[] = [];
  const Probe = () => { read = useHiddenLens(all); return null; };
  const panes = (): string[] => read[0]!.snapshot!.panes.map((pane) => pane.pane_id);
  await page.render(createElement(Probe));
  expect(panes()).not.toContain("w1E:p1");
  await act(async () => { holdSelected(all[0]!.id, "w1E:p1"); });
  expect(panes()).toContain("w1E:p1");
  await act(async () => { holdSelected(all[0]!.id, "w1E:p2"); });
  expect(panes()).not.toContain("w1E:p1");
  await page.close();
});

it("admits the hidden agent a fresh page starts on (a saved selection, a link, a notification) without any selecting", async () => {
  const page = openPage();
  const all = hide("w1E:p1");
  let read: Machine[] = [];
  const Probe = ({ pane }: { pane: string | null }) => { read = useHiddenLens(all); useHiddenSelection(all[0]!.id, pane); return null; };
  const panes = (): string[] => read[0]!.snapshot!.panes.map((pane) => pane.pane_id);
  await page.render(createElement(Probe, { pane: "w1E:p1" }));
  expect(panes()).toContain("w1E:p1");
  await page.render(createElement(Probe, { pane: "w1E:p2" }));
  expect(panes()).not.toContain("w1E:p1");
  await page.close();
});

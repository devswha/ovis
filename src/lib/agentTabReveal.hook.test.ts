import { afterEach, beforeEach, expect, test } from "bun:test";
import { createElement } from "react";
import { openPage, type Page } from "./page.fixture.ts";

import { useAgentTabReveal } from "./agentTabReveal.ts";

type Tab = { id: number; owner: string | null };

let page: Page;
let shown: number[];
beforeEach(() => { page = openPage(); shown = []; });
afterEach(async () => { await page.close(); });

function Probe({ tabs, pane, room }: { tabs: Tab[] | null; pane: string | null; room: boolean }) {
  useAgentTabReveal(tabs, pane, room, (id) => shown.push(id));
  return null;
}

const render = (tabs: Tab[] | null, pane: string | null = "t2", room = true) => page.render(createElement(Probe, { tabs, pane, room }));

test("shows the tab the selected pane's agent opens, not the ones already listed", async () => {
  await render([{ id: 1, owner: "t2" }]);
  expect(shown).toEqual([]);
  await render([{ id: 1, owner: "t2" }, { id: 2, owner: "t2" }]);
  expect(shown).toEqual([2]);
  await render([{ id: 1, owner: "t2" }, { id: 2, owner: "t2" }]);
  expect(shown).toEqual([2]);
});

test("leaves another pane's tab, a person's own and one opened while the place is taken as cards", async () => {
  await render([]);
  await render([{ id: 3, owner: "t9" }, { id: 4, owner: null }]);
  await render([{ id: 3, owner: "t9" }, { id: 4, owner: null }, { id: 5, owner: "t2" }], "t2", false);
  await render([{ id: 3, owner: "t9" }, { id: 4, owner: null }, { id: 5, owner: "t2" }], "t2", true);
  expect(shown).toEqual([]);
});

test("takes a browser turned on again as a first list", async () => {
  await render([]);
  await render(null);
  await render([{ id: 6, owner: "t2" }]);
  expect(shown).toEqual([]);
});

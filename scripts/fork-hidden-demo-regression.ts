import assert from "node:assert/strict";
import { HIDDEN_WORKSPACE_ID } from "../shared/fork/pane.ts";
import { type Machine } from "../shared/machines.ts";
import { withDemoBrowser } from "./demo-browser.ts";

await withDemoBrowser({ tempPrefix: "ovis-fork-hidden-" }, async ({ baseUrl, newContext, evidence }) => {
  const context = await newContext({ viewport: { width: 1440, height: 900 } });
  try {
    await context.addInitScript(() => localStorage.setItem("ovis:sidebar-list-switch", "true"));
    const page = await context.newPage();
    const hasHiddenWorkspace = () => page.evaluate(async (id) => {
      const { machines } = await (await fetch("/api/machines")).json() as { machines: Machine[] };
      return machines.some((machine) => machine.snapshot?.workspaces.some((workspace) => workspace.workspace_id === id));
    }, HIDDEN_WORKSPACE_ID);
    await page.goto(baseUrl);
    await page.locator(".machine-list .machine-group").first().waitFor();
    assert.equal(await hasHiddenWorkspace(), false, "the default roster has no hidden workspace fixture");
    assert.equal(await page.getByRole("button", { name: /^\+\d+ hidden$/ }).count(), 0);

    await page.goto(`${baseUrl}?demo_hidden=1`);
    await page.locator(".machine-list .machine-group").first().waitFor();
    assert.equal(await hasHiddenWorkspace(), true);
    assert.equal(await page.locator(".machine-list").getByText("assistant", { exact: true }).count(), 0);
    assert.equal(await page.locator(".sidebar-shell :is(.machine-list, .agent-list)").getByText("Personal assistant", { exact: true }).count(), 0);

    const agents = page.getByRole("region", { name: "Agents", exact: true });
    const section = agents.locator(".fork-hidden-agents");
    const toggle = section.getByRole("button", { name: "+1 hidden", exact: true });
    assert.equal(await toggle.count(), 1, "the hidden count belongs to the Agents section");
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    const ready = await agents.getByRole("button", { name: /^\+\d+ ready$/i }).boundingBox();
    assert.ok(ready && (await toggle.boundingBox())!.y >= ready.y + ready.height, "the list shows hidden just below ready");
    const lists = page.getByRole("group", { name: "Sidebar lists" });
    await lists.getByRole("button", { name: "Workspaces", exact: true }).click();
    assert.equal(await toggle.count(), 0);
    await lists.getByRole("button", { name: /^Agents/ }).click();
    assert.equal(await toggle.isVisible(), true);
    await lists.getByRole("button", { name: "All", exact: true }).click();
    const heading = agents.getByRole("button", { name: /^Agents/ });
    await heading.click();
    assert.equal(await toggle.isVisible(), false, "folding Agents folds its hidden count too");
    await heading.click();
    const hidden = section.getByRole("button", { name: /Personal assistant/ });
    assert.equal(await hidden.count(), 0);
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    await hidden.click();
    await page.getByRole("heading", { name: "Personal assistant", exact: true }).waitFor();
    assert.equal(await page.locator(".header-tabs .tab-strip-tab").count(), 0, "hidden agents do not enter the tab strip");
    console.log("PASS hidden agents fold with the Agents section, stay out of the ordinary roster, and open from +1 hidden");
  } finally {
    await context.close();
  }

  for (const officeFullHeight of [false, true]) for (const navigation of ["default", "rail"]) {
    const label = `office-${officeFullHeight ? "full" : "split"}-${navigation}`;
    const context = await newContext({ viewport: { width: 1280, height: 900 } });
    try {
      await context.addInitScript((settings) => localStorage.setItem("ovis:fork-settings", JSON.stringify(settings)),
        { agentsView: "office", officeFullHeight, navigation });
      const page = await context.newPage();
      await page.goto(`${baseUrl}?demo_hidden=1`);
      const office = page.locator(".fork-office");
      const toggle = page.getByRole("button", { name: "+1 hidden", exact: true });
      const footer = page.locator(".sidebar-footer");
      await office.waitFor();
      const floorEdge = () => office.evaluate((node) => Math.min(node.getBoundingClientRect().bottom, node.parentElement!.getBoundingClientRect().bottom));
      const hidden = page.locator(".fork-hidden-agents");
      const clear = "rgba(0, 0, 0, 0)";
      const fill = () => hidden.evaluate((node) => getComputedStyle(node).backgroundColor);
      const bottom = (await page.locator(".sidebar-shell").boundingBox())!;
      const folded = (await toggle.boundingBox())!;
      assert.ok(Math.abs(await floorEdge() - bottom.y - bottom.height) < 1, `${label}: the floor reaches the sidebar bottom`);
      const foot = await footer.boundingBox();
      assert.ok(Math.abs(folded.y + folded.height - (foot?.y ?? bottom.y + bottom.height)) < 1, `${label}: the row sits directly over the footer`);
      assert.equal(await fill(), clear);
      const desksEnd = await office.locator(".fork-office-seat").evaluateAll((seats) => Math.max(...seats.map((seat) => seat.getBoundingClientRect().bottom)));
      assert.ok(desksEnd <= folded.y, `${label}: the folded dock leaves the last desks uncovered`);
      const before = await office.boundingBox();
      if (evidence) await page.locator(".sidebar").screenshot({ path: `${evidence}/${label}-hidden.png` });
      await toggle.click();
      await hidden.getByRole("button", { name: /Personal assistant/ }).waitFor();
      assert.notEqual(await fill(), clear);
      assert.deepEqual(await office.boundingBox(), before, `${label}: expanding the list doesn't move the floor`);
      if (evidence) await page.locator(".sidebar").screenshot({ path: `${evidence}/${label}-expanded.png` });
      await toggle.click();
      assert.equal(await fill(), clear);
      await page.goto(baseUrl);
      await office.waitFor();
      assert.equal(await toggle.count(), 0);
      assert.ok(Math.abs(await floorEdge() - bottom.y - bottom.height) < 1, `${label}: the floor still reaches the bottom without a hidden row`);
      if (evidence) await page.locator(".sidebar").screenshot({ path: `${evidence}/${label}-no-hidden.png` });
      console.log(`PASS ${label}: folded and expanded hidden row overlay the floor`);
    } finally { await context.close(); }
  }
});

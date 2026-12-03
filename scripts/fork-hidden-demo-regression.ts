import assert from "node:assert/strict";
import { HIDDEN_WORKSPACE_ID } from "../shared/fork/pane.ts";
import { type Machine } from "../shared/machines.ts";
import { withDemoBrowser } from "./demo-browser.ts";

await withDemoBrowser({ tempPrefix: "ovis-fork-hidden-" }, async ({ baseUrl, newContext }) => {
  const context = await newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    const hasHiddenWorkspace = () => page.evaluate(async (id) => {
      const { machines } = await (await fetch("/api/machines")).json() as { machines: Machine[] };
      return machines.some((machine) => machine.snapshot?.workspaces.some((workspace) => workspace.workspace_id === id));
    }, HIDDEN_WORKSPACE_ID);
    await page.goto(baseUrl);
    await page.locator(".machine-list .machine-group").first().waitFor();
    assert.equal(await hasHiddenWorkspace(), false, "the default roster has no hidden workspace fixture");

    await page.goto(`${baseUrl}?demo_hidden=1`);
    await page.locator(".machine-list .machine-group").first().waitFor();
    assert.equal(await hasHiddenWorkspace(), true);
    assert.equal(await page.locator(".machine-list").getByText("assistant", { exact: true }).count(), 0);
    assert.equal(await page.locator(".sidebar").getByText("Personal assistant", { exact: true }).count(), 0);

    await page.goto(`${baseUrl}?app=inbox&demo_hidden=1`);
    const inbox = page.getByRole("region", { name: "Agent inbox", exact: true });
    await inbox.locator(".inbox-row").first().waitFor();
    const hidden = inbox.getByRole("button", { name: /Personal assistant/ });
    assert.equal(await hidden.count(), 0);
    await inbox.getByRole("button", { name: "Filter by state", exact: true }).click();
    await page.getByText("Hidden", { exact: true }).click();
    await hidden.waitFor();
    assert.equal(await inbox.locator(".inbox-row").count(), 1);
    await hidden.click();
    await page.locator(".thread-name").getByText("Personal assistant", { exact: true }).waitFor();
    console.log("PASS hidden demo workspace stays out of the ordinary roster and opens from the Hidden filter");
  } finally {
    await context.close();
  }
});

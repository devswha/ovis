/** Navigation → Rail over the demo, never a live session: the rail beside the workspaces sidebar. */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import panes from "../site/demo/fixtures/panes.json";
import { withDemoBrowser, type DemoBrowserSession } from "./demo-browser.ts";
import { serveDemo } from "./demo-server.ts";

// Headless Chrome has no notch: the served CSS gets a 28px top inset in its place, as a landscape phone has.
const SAFE_TOP = 28;
const shots = process.env["QA_SHOTS"];
if (shots) mkdirSync(shots, { recursive: true });

async function open({ newContext, baseUrl }: DemoBrowserSession, viewport: { width: number; height: number }, theme: "dark" | "light", path: string, run: (page: Page) => Promise<void>, navigation = "rail"): Promise<void> {
  const context = await newContext({ viewport, isMobile: true, hasTouch: true });
  try {
    await context.addInitScript(({ theme, navigation }) => {
      localStorage.setItem("ovis:settings", JSON.stringify({ language: "en", alertsOn: false, theme }));
      localStorage.setItem("ovis:fork-settings", JSON.stringify({ navigation, pullRequests: true, notes: true }));
    }, { theme, navigation });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${baseUrl}${path}`);
    await run(page);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}

/** The rail's surface at its top-left corner, under the top inset, and its first button's top. */
const railTop = (page: Page, rail: string) => page.evaluate((rail) => {
  const node = document.querySelector(rail)!;
  const box = node.getBoundingClientRect();
  const under = document.elementFromPoint(box.x + 2, 2);
  return { top: box.y, corner: under?.closest(rail) === node, button: node.querySelector("button")!.getBoundingClientRect().y };
}, rail);

await withDemoBrowser({
  tempPrefix: "ovis-fork-rail-demo-",
  serve(app) {
    for (const file of readdirSync(app, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".css"))) {
      const path = join(app, file);
      writeFileSync(path, readFileSync(path, "utf8").replace(/env\(safe-area-inset-top(?:,\s*0(?:px)?)?\)/g, `${SAFE_TOP}px`));
    }
    return serveDemo(app);
  },
}, async (session) => {
  const landscape = { width: 844, height: 390 };
  for (const theme of ["dark", "light"] as const) {
    await open(session, landscape, theme, `?pane=${encodeURIComponent(panes.api)}`, async (page) => {
      const rail = ".sidebar > .fork-rail";
      await page.locator(rail).waitFor();
      assert.equal(await page.locator(".sidebar-footer-row").getByRole("button", { name: /^(Notes|Pull requests)$/ }).count(), 0);
      const top = await railTop(page, rail);
      assert.ok(top.corner, `${theme}: the rail reaches the window's top, not the header's at ${top.top}px`);
      assert.ok(top.button > SAFE_TOP, `${theme}: the first button clears the safe area`);
      const selector = '.fork-rail .fork-place-button[aria-current="page"]';
      const current = page.locator(selector);
      await current.waitFor();
      const fill = () => current.evaluate((button) => getComputedStyle(button).backgroundColor);
      const transparent = "rgba(0, 0, 0, 0)";
      assert.equal(await fill(), transparent, `${theme}: Rail marks the current place with its glyph, not a fill`);
      await current.hover();
      assert.equal(await fill(), transparent, `${theme}: hovering does not fill the current place`);
      await page.mouse.down();
      await page.waitForFunction(([selector, transparent]) => getComputedStyle(document.querySelector(selector)!).backgroundColor !== transparent, [selector, transparent] as const);
      await page.mouse.move(700, 300);
      await page.mouse.up();
      if (shots) await page.screenshot({ path: join(shots, `rail-landscape-${theme}.png`) });
    });
    console.log(`PASS ${theme}: the wide workspace rail spans the safe area without obscuring its first button`);

    // The phone drawer has the same places but does not show a rail.
    await open(session, { width: 390, height: 844 }, theme, `?pane=${encodeURIComponent(panes.api)}`, async (page) => {
      await page.getByRole("button", { name: "Open workspace list", exact: true }).click();
      const drawer = page.locator("#workspace-drawer.is-open");
      await drawer.waitFor();
      assert.equal(await page.locator(".fork-rail").count(), 0, `${theme}: a phone draws no rail`);
      await drawer.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
      if (shots) await page.screenshot({ path: join(shots, `rail-phone-drawer-${theme}.png`) });
      const footer = drawer.locator(".sidebar-footer-row");
      assert.deepEqual(await footer.locator("button").evaluateAll((buttons) => buttons.slice(0, 3).map((button) => button.getAttribute("aria-label"))), ["Settings", "Pull requests", "Notes"]);
      for (const name of ["Notes", "Pull requests"]) {
        await footer.getByRole("button", { name, exact: true }).click();
        const place = drawer.getByRole("region", { name, exact: true });
        await place.waitFor();
        assert.equal(await page.locator("#drawer-toggle").isVisible(), false);
        assert.ok(await place.getByRole("searchbox").isVisible());
        if (name === "Notes") await place.getByRole("button", { name: "Back", exact: true }).click();
        else await page.goBack();
        await drawer.locator(".machine-group").first().waitFor();
        assert.ok(await page.locator("#drawer-toggle").isVisible());
      }
      await page.goBack();
      await drawer.waitFor({ state: "hidden" });
    });
    console.log(`PASS ${theme}: Notes and Pull requests open from the phone drawer and Back returns to workspaces first`);
  }

  for (const navigation of ["default", "rail"]) {
    await open(session, { width: 1280, height: 900 }, "dark", `?pane=${encodeURIComponent(panes.api)}`, async (page) => {
      const chrome = page.locator(".app-header").locator(".new-workspace-button, .sidebar-toggle, .header-tabs");
      const header = page.locator(".app-header");
      for (const name of ["Notes", "Pull requests"]) {
        assert.equal(await chrome.locator("visible=true").count(), 3);
        const headerHeight = (await header.boundingBox())!.height;
        await page.getByRole("button", { name, exact: true }).click();
        const place = page.getByRole("region", { name, exact: true });
        await place.waitFor();
        assert.equal(await chrome.locator("visible=true").count(), 0, `${navigation}: ${name} hides workspace chrome`);
        assert.equal((await page.locator(".fork-github-slot").boundingBox())!.y, SAFE_TOP, `${navigation}: ${name} uses the freed space`);
        assert.ok(await place.getByRole("button", { name: /^Search / }).isVisible());
        if (name === "Notes") assert.ok(await place.getByRole("button", { name: "New note" }).isVisible());
        await place.locator(".fork-github-summary").first().click();
        await page.locator(name === "Notes" ? ".fork-note-editor .ProseMirror" : ".fork-github-pull-meta").waitFor();
        if (shots) await page.screenshot({ path: join(shots, `places-${navigation}-${name === "Notes" ? "notes" : "pull-requests"}.png`) });
        await page.evaluate(() => { document.documentElement.dataset.windowControls = ""; });
        assert.equal((await header.boundingBox())!.height, headerHeight, "the window controls keep their title bar");
        assert.equal(await chrome.locator("visible=true").count(), 0);
        await page.evaluate(() => { delete document.documentElement.dataset.windowControls; });
        await page.getByRole("button", { name: "Workspace list", exact: true }).click();
        assert.equal(await chrome.locator("visible=true").count(), 3, "the workspace chrome returns");
      }
    }, navigation);
    console.log(`PASS ${navigation}: wide Notes and Pull requests use the header space without losing their own controls`);
  }
});

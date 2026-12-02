import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import panes from "../site/demo/fixtures/panes.json";
import { withDemoBrowser } from "./demo-browser.ts";

// Only this disposable demo fixture is rewritten; no live session is read. The api agent gets four sub-agents (three
// pets and +1 at its desk) and the web agent finished 14 minutes ago, for the board's "SHIPPED 14M".
const evidence = process.env["UI_EVIDENCE_DIR"];
const patch = `(() => {
  const EventSourceDemo = window.EventSource;
  const roster = (machines) => {
    const out = structuredClone(machines);
    const snapshot = out.find((machine) => machine.id === "local")?.snapshot;
    if (!snapshot) return out;
    const lead = snapshot.panes.find((pane) => pane.pane_id === ${JSON.stringify(panes.api)});
    const own = snapshot.agents.find((agent) => agent.pane_id === ${JSON.stringify(panes.api)});
    if (lead && own && !snapshot.panes.some((pane) => pane.parent_pane_id === lead.pane_id)) {
      ["codex", "claude", "pi", "claude"].forEach((agent, i) => {
        const pane_id = "w1C:s" + i;
        snapshot.panes.push({ ...structuredClone(lead), pane_id, terminal_id: "term_s" + i, focused: false, parent_pane_id: lead.pane_id, agent, agent_status: i === 2 ? "idle" : "working" });
        snapshot.agents.push({ ...structuredClone(own), pane_id, agent, display_agent: undefined, name: agent });
      });
    }
    const web = snapshot.panes.find((pane) => pane.pane_id === ${JSON.stringify(panes.web)});
    if (web) Object.assign(web, { agent_status: "done", changed_at: Date.now() - 14 * 60000 });
    return out;
  };
  window.EventSource = class extends EventTarget {
    constructor(url, options) {
      super(); this.inner = new EventSourceDemo(url, options); this.readyState = 1;
      this.inner.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.type === "machines") message.machines = roster(message.machines);
        this.onmessage?.(new MessageEvent("message", { data: JSON.stringify(message) }));
      };
      // what the PC's event stream sends when its Omarchy theme changes (lib/omarchyTheme.ts's receiveOmarchyTheme)
      window.__omarchy = (theme) => this.onmessage?.(new MessageEvent("message", { data: JSON.stringify({ type: "omarchy-theme", theme }) }));
      this.inner.onerror = (event) => this.onerror?.(event);
      this.inner.onopen = (event) => this.onopen?.(event);
    }
    close() { this.inner.close(); this.readyState = 2; }
  };
})();`;

// Two Omarchy themes as a device's colors.toml sends them: a warm dark one (gruvbox) and a blue dark one (nord)
const OMARCHY = {
  gruvbox: { name: "gruvbox", mode: "dark", colors: { background: "#282828", dark_background: "#1d2021", foreground: "#ebdbb2", bright_foreground: "#fbf1c7", accent: "#d79921", selection: "#3c3836", muted: "#928374",
    red: "#cc241d", yellow: "#d79921", green: "#98971a", cyan: "#689d6a", blue: "#458588", magenta: "#b16286", bright_red: "#fb4934", bright_yellow: "#fabd2f", bright_green: "#b8bb26", bright_cyan: "#8ec07c", bright_blue: "#83a598", bright_magenta: "#d3869b" } },
  nord: { name: "nord", mode: "dark", colors: { background: "#2e3440", dark_background: "#242933", foreground: "#d8dee9", bright_foreground: "#eceff4", accent: "#88c0d0", selection: "#434c5e", muted: "#6b7791",
    red: "#bf616a", yellow: "#ebcb8b", green: "#a3be8c", cyan: "#8fbcbb", blue: "#81a1c1", magenta: "#b48ead", bright_red: "#d08770", bright_yellow: "#f0d399", bright_green: "#b5d19f", bright_cyan: "#9fcfce", bright_blue: "#5e81ac", bright_magenta: "#c3a0bd" } },
} as const;

const SCREENS = [
  { name: "phone", viewport: { width: 390, height: 844 }, phone: true },
  // a Xiaomi Fold's inner screen: a wide drawer whose office is shorter than the sidebar's, so its wall is too
  { name: "fold", viewport: { width: 730, height: 823 }, phone: true },
  { name: "desktop", viewport: { width: 1280, height: 900 }, phone: false },
] as const;

await withDemoBrowser({ tempPrefix: "ovis-pixel-office-", prefix: "/", afterTransport: '<script src="./pixel-office.js"></script>' }, async ({ app, newContext, baseUrl }) => {
  writeFileSync(join(app, "pixel-office.js"), patch);
  for (const screen of SCREENS) for (const theme of ["dark", "light"] as const) {
    const label = `${screen.name} ${theme}`;
    const context = await newContext({ viewport: screen.viewport, isMobile: screen.phone, hasTouch: screen.phone, colorScheme: theme });
    try {
      await context.addInitScript((value) => {
        if (localStorage.getItem("ovis:settings") === null) localStorage.setItem("ovis:settings", JSON.stringify({ language: "en", theme: value, agentsView: "office" }));
      }, theme);
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`${baseUrl}?pane=${encodeURIComponent(panes.api)}`);
      if (screen.phone) await page.getByRole("button", { name: "Open workspace list", exact: true }).click();
      const shell = page.locator(screen.phone ? "#workspace-drawer" : ".sidebar-shell");
      const toggle = page.locator(".agents-sidebar .agent-section-toggle").first();
      await toggle.waitFor();
      // the Agents section folded: only its header, the office put away with the list
      if (await toggle.getAttribute("aria-expanded") === "true") await toggle.click();
      assert.equal(await page.locator(".fork-office:visible").count(), 0, `${label}: folded, no office drawn`);
      const board = await page.locator(".fork-office-board").evaluate((node) => ({
        moving: node.querySelector(".fork-office-board-frames")!.getAnimations().length,
        still: getComputedStyle(node.querySelector(".fork-office-board-still")!).display,
      }));
      assert.deepEqual(board, { moving: 1, still: "none" }, `${label}: the board scrolls its frames`);
      if (evidence) await shell.screenshot({ path: join(evidence, `office-${screen.name}-${theme}-folded.png`) });
      await toggle.click();
      const office = page.locator(".fork-office").first();
      await office.waitFor();
      await page.locator(`.fork-office-desk[data-pane="${panes.api}"] .fork-office-intern`).first().waitFor();
      const seen = await office.evaluate((node) => ({
        sideways: node.scrollWidth - node.clientWidth,
        rects: node.querySelectorAll(".fork-office-room rect").length,
        interns: node.querySelectorAll(".fork-office-intern").length,
        more: node.querySelector(".fork-office-more")?.textContent ?? null,
        board: node.querySelector(".fork-office-board-text")?.textContent ?? "",
        friends: document.querySelectorAll(".agent-friend:not(.is-pet) img").length,
      }));
      assert.equal(seen.sideways, 0, `${label}: the office does not scroll sideways`);
      assert.ok(seen.rects > 200, `${label}: the room is drawn`);
      assert.equal(seen.interns, 3, `${label}: three interns at the api desk`);
      assert.equal(seen.more, "+1", `${label}: then +1`);
      assert.match(seen.board, /NEEDS YOU|SHIPPED/, `${label}: the board says who needs you or who shipped`);
      assert.equal(seen.friends, 0, `${label}: no agent friend's face while the office is on`);
      if (evidence) await shell.screenshot({ path: join(evidence, `office-${screen.name}-${theme}-unfolded.png`) });
      if (screen.phone) {
        await page.locator("button.fork-office-board").tap();
        assert.equal(await page.locator(".fork-office-board-full").count(), 1, `${label}: a tap opens the board's workspace choices`);
        await page.locator("button.fork-office-board").tap();
      }

      if (!screen.phone) {
        // an intern opens its own pane, and its pet shows which one you are on
        const intern = page.locator(`.fork-office-desk[data-pane="${panes.api}"] button.fork-office-intern`).nth(1);
        await intern.click();
        await page.waitForFunction(() => document.querySelector('.fork-office-desk button.fork-office-intern[aria-current="true"]') !== null);
        // every endless motion of the office runs by the Web Animations API, on the GPU: no CSS animation, whose laps would
        // wake the main thread through React's animationiteration listener (office/loop.ts)
        const loops = () => page.evaluate(() => {
          const all = document.getAnimations().filter((each) => ((each.effect as KeyframeEffect | null)?.target as Element | null)?.closest(".fork-office, .office-pet, .agent-friend"));
          return { css: all.filter((each) => each instanceof CSSAnimation).length, gpu: all.filter((each) => !(each instanceof CSSAnimation)).length };
        });
        const moving = await loops();
        assert.ok(moving.css === 0 && moving.gpu > 0, `${label}: the office's loops are Web Animations: ${JSON.stringify(moving)}`);
        await page.emulateMedia({ reducedMotion: "reduce" });
        const quiet = await page.locator(".fork-office-board").evaluate((node) => [getComputedStyle(node.querySelector(".fork-office-board-frames")!).display, node.querySelector(".fork-office-board-still")!.textContent]);
        assert.equal(quiet[0], "none", `${label}: reduced motion holds the board still`);
        // and every pet at its desk still (a working pet's claws and bob move otherwise), every light of the room too
        assert.ok(await page.locator(".office-pet :is(.office-move, .office-blink)").count() > 0, `${label}: the desks' pets have moving parts to hold still`);
        assert.deepEqual(await loops(), { css: 0, gpu: 0 }, `${label}: reduced motion holds every pet and light still`);
        assert.ok((quiet[1] ?? "").length > 0, `${label}: on one line that fits`);
        // the workspace menu also opens from the keyboard
        const board = page.locator("button.fork-office-board");
        await board.focus();
        await page.keyboard.press("Enter");
        assert.equal(await page.getByRole("button", { name: "All workspaces", exact: true }).getAttribute("aria-current"), "true",
          `${label}: Enter opens the workspace menu`);
        // however many lines, the open panel stays inside the office and the keys that scroll a list scroll it
        const end = await page.evaluate(() => {
          const panel = document.querySelector<HTMLElement>(".fork-office-board-full")!;
          for (let i = 0; i < 40; i++) panel.append(Object.assign(document.createElement("li"), { textContent: `! INVESTIGATE AUTHENTICATION FAILURE ${i} NEEDS YOU` }));
          const room = panel.closest(".fork-office")!.getBoundingClientRect(), box = panel.getBoundingClientRect();
          return box.bottom <= room.bottom ? panel.scrollHeight - panel.clientHeight : -1;
        });
        assert.ok(end > 0, `${label}: the open board stays inside the office with lines to scroll`);
        const scrolled = [];
        for (const key of ["ArrowDown", "PageDown", "End", "ArrowUp", "Home"]) {
          await page.keyboard.press(key);
          scrolled.push(await page.evaluate(() => Math.round(document.querySelector<HTMLElement>(".fork-office-board-full")!.scrollTop)));
        }
        assert.ok(scrolled[0]! > 0 && scrolled[1]! > scrolled[0]! && scrolled[2] === end && scrolled[3]! < end && scrolled[4] === 0,
          `${label}: Arrow, Page, End and Home keys scroll the open board: ${JSON.stringify({ scrolled, end })}`);
        assert.equal(await board.getAttribute("aria-expanded"), "true", `${label}: scrolling keeps the board open`);
        await page.evaluate(() => { const panel = document.querySelector<HTMLElement>(".fork-office-board-full")!; panel.replaceChildren(...[...panel.children].slice(0, -40)); });
        if (evidence) await office.screenshot({ path: join(evidence, `office-${screen.name}-${theme}-board-open.png`) });
        await page.keyboard.press("Escape");
        await page.emulateMedia({ reducedMotion: "no-preference" });
      }

      await page.goto(`${baseUrl}?app=inbox`);
      await page.locator(".mode-inbox .inbox-item").first().waitFor();
      const inbox = await page.locator(".mode-inbox").evaluate((list) => ({
        pets: list.querySelectorAll(".agent-friend.is-pet .office-pet").length,
        friends: list.querySelectorAll(".agent-friend:not(.is-pet)").length,
      }));
      assert.ok(inbox.pets > 0, `${label}: the inbox rows draw the harness pets`);
      assert.equal(inbox.friends, 0, `${label}: and no friend`);
      if (evidence) await page.locator(".mode-inbox").screenshot({ path: join(evidence, `inbox-${screen.name}-${theme}.png`) });
      assert.deepEqual(errors, [], `${label}: no page error`);
      console.log(`ok ${label}: ${JSON.stringify({ ...seen, ...inbox })}`);
    } finally {
      await context.close();
    }
  }

  for (const screen of SCREENS) {
    const context = await newContext({ viewport: screen.viewport, isMobile: screen.phone, hasTouch: screen.phone, colorScheme: "dark" });
    try {
      await context.addInitScript(() => {
        if (localStorage.getItem("ovis:settings") === null) localStorage.setItem("ovis:settings", JSON.stringify({ language: "en", theme: "dark" }));
        if (localStorage.getItem("ovis:fork-settings") === null) localStorage.setItem("ovis:fork-settings", JSON.stringify({ agentsView: "office", officeThisWorkspace: true }));
        if (localStorage.getItem("ovis:agents-collapsed") === null) localStorage.setItem("ovis:agents-collapsed", "0");
      });
      const page = await context.newPage();
      const visit = async () => {
        await page.goto(`${baseUrl}?pane=${encodeURIComponent(panes.api)}`);
        if (screen.phone) await page.getByRole("button", { name: "Open workspace list", exact: true }).click();
      };
      await visit();
      await page.locator(".fork-office-desk").first().waitFor();
      if (evidence) await page.screenshot({ path: join(evidence, `office-${screen.name}-before.png`) });

      await page.evaluate(() => {
        const settings = JSON.parse(localStorage.getItem("ovis:fork-settings")!);
        localStorage.setItem("ovis:fork-settings", JSON.stringify({ ...settings, officeFullHeight: true }));
        localStorage.setItem("ovis:agents-collapsed", "1");
      });
      await visit();
      const drawer = page.locator("#workspace-drawer[data-fork-office-full]");
      const desks = drawer.locator(".fork-office-desk");
      await page.waitForFunction(() => document.querySelectorAll("#workspace-drawer .fork-office-desk").length > 1);
      assert.equal(await drawer.locator(".agent-section-toggle, .pcs-sidebar, .sidebar-split").count(), 0);
      const bounds = await drawer.locator(".fork-office").evaluate((office) => {
        const shell = office.closest(".sidebar-shell")!.getBoundingClientRect();
        const room = office.getBoundingClientRect();
        return { top: room.top - shell.top, bottom: room.bottom - shell.bottom, width: room.width - shell.width };
      });
      assert.ok(Math.abs(bounds.top) <= 1 && bounds.bottom >= -1 && Math.abs(bounds.width) <= 1, JSON.stringify(bounds));
      const controls = screen.phone ? "#drawer-toggle" : ".new-workspace-button, .sidebar-toggle";
      for (const control of await page.locator(controls).all()) {
        assert.equal(await control.evaluate((node) => getComputedStyle(node).backgroundColor), "rgba(0, 0, 0, 0)");
      }
      const board = drawer.locator("button.fork-office-board");
      await board.click();
      const all = drawer.getByRole("button", { name: "All workspaces", exact: true });
      assert.equal(await all.getAttribute("aria-current"), "true");
      if (evidence) await page.screenshot({ path: join(evidence, `office-${screen.name}-after.png`) });
      const initial = await desks.count();
      await drawer.locator("button.fork-office-place:not([aria-current])").first().click();
      assert.ok(await desks.count() < initial, "workspace filters the desks");
      assert.equal(new URL(page.url()).searchParams.get("pane"), panes.api);
      await board.click();
      await all.click();
      assert.equal(await desks.count(), initial);

      // a desk dragged half a cell over and a row and a half under the lowest lands there, on whole pixels, over no other
      // desk, and stays there once the page is opened again (office/layout.ts's half steps)
      const spots = () => drawer.locator(".fork-office").evaluate((node) => [...node.querySelectorAll<HTMLElement>(".fork-office-desk")]
        .map((desk) => ({ pane: desk.dataset["pane"]!, x: desk.offsetLeft, y: desk.offsetTop, left: desk.style.left, top: desk.style.top })));
      const laid = await spots();
      const xs = [...new Set(laid.map(({ x }) => x))].sort((a, b) => a - b), ys = [...new Set(laid.map(({ y }) => y))].sort((a, b) => a - b);
      assert.ok(xs.length >= 2 && ys.length >= 2, `${screen.name}: desks on two columns and two rows: ${JSON.stringify(laid)}`);
      const across = xs[1]! - xs[0]!, down = ys[1]! - ys[0]!, moved = laid.at(-1)!;
      const target = { x: Math.round(xs[0]! + across / 2), y: ys.at(-1)! + Math.round(down * 1.5) };
      const seat = drawer.locator(`.fork-office-desk[data-pane="${moved.pane}"] .fork-office-seat`);
      const grip = (await seat.boundingBox())!;
      const from = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + 10, from.y + 10, { steps: 3 });
      await page.mouse.move(from.x + target.x - moved.x + 3, from.y + target.y - moved.y - 4, { steps: 8 });
      await page.mouse.up();
      const placed = async () => {
        const now = await spots(), desk = now.find(({ pane }) => pane === moved.pane)!;
        // half a cell across from the first column, which its edge's margin may move a few pixels in
        assert.ok(desk.x > xs[0]! + 2 && desk.x < xs[1]! - 2 && Math.abs(desk.y - target.y) <= 1, `${screen.name}: the desk lands on the half step: ${JSON.stringify({ desk, target, laid })}`);
        for (const each of now) assert.ok(/^\d+px$/.test(each.left) && /^\d+px$/.test(each.top), `${screen.name}: on whole pixels: ${JSON.stringify(each)}`);
        for (const [i, one] of now.entries()) for (const other of now.slice(i + 1)) {
          assert.ok(Math.abs(one.x - other.x) >= across - 1 || Math.abs(one.y - other.y) >= down - 1, `${screen.name}: no desk over another: ${JSON.stringify([one, other])}`);
        }
      };
      await placed();
      if (evidence) await page.screenshot({ path: join(evidence, `office-${screen.name}-half-step.png`) });
      await visit();
      await drawer.locator(".fork-office-desk").first().waitFor();
      await placed();

      // Full height keeps Settings → Fork → Navigation's Rail: its places stay on the rail, beside the office, not over it
      if (!screen.phone) {
        await page.evaluate(() => {
          const settings = JSON.parse(localStorage.getItem("ovis:fork-settings")!);
          localStorage.setItem("ovis:fork-settings", JSON.stringify({ ...settings, navigation: "rail", pullRequests: true, notes: true }));
        });
        await visit();
        await drawer.locator(".fork-office-desk").first().waitFor();
        const rail = drawer.locator(":scope > .inbox-rail");
        assert.equal(await rail.count(), 1, "the rail stays beside the full-height office");
        for (const name of ["Pull requests", "Notes"]) assert.equal(await rail.getByRole("button", { name, exact: true }).count(), 1, name);
        assert.equal(await drawer.locator(".sidebar-footer-inbox").count(), 0, "no Inbox beside the gear under Rail");
        const sides = await drawer.evaluate((node) => {
          const box = (selector: string) => node.querySelector(selector)!.getBoundingClientRect();
          const header = document.querySelector(".header-side")!.getBoundingClientRect();
          return { rail: box(":scope > .inbox-rail").right, office: box(".fork-office").left, officeRight: box(".fork-office").right, drawer: node.getBoundingClientRect().right, header: header.left };
        });
        assert.ok(sides.office >= sides.rail - 1 && sides.officeRight <= sides.drawer + 1 && sides.header >= sides.rail - 1, JSON.stringify(sides));
        if (evidence) await page.screenshot({ path: join(evidence, "office-desktop-rail.png") });
      }
    } finally {
      await context.close();
    }
  }

  // The room follows the theme live: the same page, no reload, drawn in Ovis's dark and light themes and in two Omarchy
  // themes told over the event stream (what Follow Omarchy listens to), with the office, the tab's pet, the sidebar's and the inbox's.
  const context = await newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "dark" });
  try {
    await context.addInitScript(() => {
      if (localStorage.getItem("ovis:settings") === null) localStorage.setItem("ovis:settings", JSON.stringify({ language: "en", theme: "dark", agentsView: "office", followOmarchy: true, friendBadge: true }));
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${baseUrl}?pane=${encodeURIComponent(panes.api)}`);
    await page.locator(".fork-office").first().waitFor();
    await page.waitForFunction(() => typeof (window as unknown as { __omarchy?: unknown }).__omarchy === "function");
    await page.evaluate(() => { (window as unknown as { __kept: boolean }).__kept = true; });
    const look = () => page.evaluate(() => {
      const room = document.querySelector(".fork-office-room")!;
      const fills = new Set([...room.querySelectorAll("rect")].map((node) => getComputedStyle(node).fill));
      const wall = getComputedStyle(room.querySelector("rect")!).fill;
      // Pixel HQ's tabs show the program's icon: a tab keeps its harness mark, never a pet
      return { wall, fills: fills.size, bg: getComputedStyle(document.documentElement).getPropertyValue("--bg-elevated").trim(),
        tabPets: document.querySelectorAll(".tab-strip .office-pet").length };
    });
    const shoot = async (name: string) => {
      if (!evidence) return;
      await page.locator(".sidebar-shell").screenshot({ path: join(evidence, `theme-${name}-office.png`) });
      await page.locator(".tab-strip").first().screenshot({ path: join(evidence, `theme-${name}-tab.png`) }).catch(() => undefined);
    };
    const seenThemes: Record<string, Awaited<ReturnType<typeof look>>> = {};
    const steps = [["dark", null], ["gruvbox", OMARCHY.gruvbox], ["nord", OMARCHY.nord]] as const;
    for (const [name, theme] of steps) {
      if (theme !== null) await page.evaluate((value) => (window as unknown as { __omarchy: (theme: unknown) => void }).__omarchy(value), theme);
      await page.waitForFunction((expected) => expected === null || getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() === expected, theme?.colors.accent ?? null);
      seenThemes[name] = await look();
      assert.ok(seenThemes[name]!.fills > 25, `${name}: the room draws many colors`);
      assert.equal(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept), true, `${name}: the page was not reloaded`);
      await shoot(name);
    }
    assert.notEqual(seenThemes["dark"]!.wall, seenThemes["gruvbox"]!.wall, "the room's wall recolors from dark to Gruvbox without a reload");
    assert.notEqual(seenThemes["gruvbox"]!.wall, seenThemes["nord"]!.wall, "and from Gruvbox to Nord");
    // the inbox's pets in Nord too: the theme told last is the one this device drew first on the new page (boot script's cache)
    await page.goto(`${baseUrl}?app=inbox`);
    await page.locator(".mode-inbox .inbox-item .agent-friend.is-pet").first().waitFor();
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()), OMARCHY.nord.colors.accent, "the inbox is drawn in the Omarchy theme");
    if (evidence) await page.locator(".mode-inbox").screenshot({ path: join(evidence, "theme-nord-inbox.png") });
    await page.goto(`${baseUrl}?pane=${encodeURIComponent(panes.api)}`);
    await page.locator(".fork-office").first().waitFor();
    await page.waitForFunction(() => typeof (window as unknown as { __omarchy?: unknown }).__omarchy === "function");
    // light: Ovis's own, through the settings the app keeps
    await page.evaluate(() => (window as unknown as { __omarchy: (theme: unknown) => void }).__omarchy(null));
    await page.evaluate(() => { const settings = JSON.parse(localStorage.getItem("ovis:settings")!); localStorage.setItem("ovis:settings", JSON.stringify({ ...settings, theme: "light" })); });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(`${baseUrl}?pane=${encodeURIComponent(panes.api)}`);
    await page.locator(".fork-office").first().waitFor();
    seenThemes["light"] = await look();
    await shoot("light");
    assert.notEqual(seenThemes["light"]!.wall, seenThemes["dark"]!.wall, "a light theme draws a lighter room");
    for (const [name, one] of Object.entries(seenThemes)) assert.equal(one.tabPets, 0, `${name}: tabs keep their harness marks, no pets`);
    assert.deepEqual(errors, [], "no page error while the theme switches");
    console.log(`ok themes: ${JSON.stringify(seenThemes)}`);
  } finally {
    await context.close();
  }
});

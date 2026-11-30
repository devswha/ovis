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
        moving: getComputedStyle(node.querySelector(".fork-office-board-frames")!).animationName,
        still: getComputedStyle(node.querySelector(".fork-office-board-still")!).display,
      }));
      assert.deepEqual(board, { moving: "fork-office-frames", still: "none" }, `${label}: the board scrolls its frames`);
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
        assert.equal(await page.locator(".fork-office-board-full").count(), 1, `${label}: a tap opens the board's lines whole`);
        await page.locator("button.fork-office-board").tap();
      }

      if (!screen.phone) {
        // an intern opens its own pane, and its pet shows which one you are on
        const intern = page.locator(`.fork-office-desk[data-pane="${panes.api}"] button.fork-office-intern`).nth(1);
        await intern.click();
        await page.waitForFunction(() => document.querySelector('.fork-office-desk button.fork-office-intern[aria-current="true"]') !== null);
        await page.emulateMedia({ reducedMotion: "reduce" });
        const quiet = await page.locator(".fork-office-board").evaluate((node) => [getComputedStyle(node.querySelector(".fork-office-board-frames")!).display, node.querySelector(".fork-office-board-still")!.textContent]);
        assert.equal(quiet[0], "none", `${label}: reduced motion holds the board still`);
        // and every pet still, at its desk and as the tab's avatar (a working pet's claws and bob move otherwise)
        const pets = await page.evaluate(() => [...document.querySelectorAll(".office-pet :is(.office-move, .office-blink)")]
          .map((node) => [node.closest(".agent-friend.is-pet") !== null, getComputedStyle(node).animationName]));
        assert.ok(pets.some(([avatar]) => avatar), `${label}: a tab's avatar pet has moving parts to hold still`);
        assert.deepEqual([...new Set(pets.map(([, name]) => name))], ["none"], `${label}: reduced motion holds every pet still`);
        assert.ok((quiet[1] ?? "").length > 0, `${label}: on one line that fits`);
        // its lines whole, from a key, still
        const board = page.locator("button.fork-office-board");
        await board.focus();
        await page.keyboard.press("Enter");
        const whole = await board.evaluate((node) => [node.getAttribute("aria-label"), [...node.querySelectorAll(".fork-office-board-full > span")].map((line) => line.textContent).join(" · ")]);
        assert.ok(whole[0] && whole[0] === whole[1], `${label}: Enter opens the board's lines whole: ${JSON.stringify(whole)}`);
        // however many lines, the open panel stays inside the office and the keys that scroll a list scroll it
        const end = await page.evaluate(() => {
          const panel = document.querySelector<HTMLElement>(".fork-office-board-full")!;
          for (let i = 0; i < 40; i++) panel.append(Object.assign(document.createElement("span"), { textContent: `! INVESTIGATE AUTHENTICATION FAILURE ${i} NEEDS YOU` }));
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
      const pet = document.querySelector(".tab-strip-faces .agent-friend.is-pet");
      const svg = pet?.querySelector(".office-pet")?.getBoundingClientRect();
      const heads = [...document.querySelectorAll(".tab-strip-faces .office-pet")].map((node) => node.getBoundingClientRect());
      const apart = heads.every((a, i) => heads.every((b, j) => i >= j || a.right <= b.left || b.right <= a.left));
      return { wall, fills: fills.size, apart, bg: getComputedStyle(document.documentElement).getPropertyValue("--bg-elevated").trim(),
        pet: svg === undefined ? null : { w: svg.width, h: svg.height, x: svg.x, y: svg.y, box: pet!.getBoundingClientRect().width, badge: pet!.querySelector(".agent-friend-badge") !== null } };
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
    // the tab's pet: whole pixels, square, inside its box, and no harness badge though Harness badge is on (Pixel HQ's pets wear none)
    for (const [name, one] of Object.entries(seenThemes)) {
      const pet = one.pet;
      assert.ok(pet !== null, `${name}: the tab draws the agent's pet`);
      assert.ok(Number.isInteger(pet.w) && pet.w % 22 === 0 && pet.w === pet.h, `${name}: the tab's pet is a whole number of pixels per cell and square: ${pet.w}x${pet.h}`);
      assert.ok(one.apart, `${name}: a split tab's heads do not overlap`);
      assert.ok(pet.w <= pet.box, `${name}: the tab's pet stays inside its box: ${JSON.stringify(pet)}`);
      assert.equal(pet.badge, false, `${name}: the tab's pet wears no harness badge`);
    }
    assert.deepEqual(errors, [], "no page error while the theme switches");
    console.log(`ok themes: ${JSON.stringify(seenThemes)}`);
  } finally {
    await context.close();
  }
});

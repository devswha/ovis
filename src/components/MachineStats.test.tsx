import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { act, createElement } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { openPage, type Page } from "../lib/page.fixture.ts";

import type { Machine } from "../../shared/machines.ts";
import type { SystemReport } from "../../shared/system.ts";
import type { AppActions } from "../lib/actions.ts";
import { SettingsProvider } from "../lib/settings.ts";
import { MachineSidebar } from "./MachineSidebar.tsx";
import { PcLoadStatus } from "./MachineStats.tsx";
import { StatusBar } from "./StatusBar.tsx";

const REPORT: SystemReport = {
  sampled_at: 1_700_000_000_000,
  platform: "linux",
  cpu_count: 8,
  cpu_percent: 20,
  memory: { used: 12 * 1024 ** 3, total: 32 * 1024 ** 3, percent: 37.5 },
  load: [1.25, 0.9, 0.75],
  uptime_s: 90_000,
  disks: [
    { path: "/", used: 220 * 1024 ** 3, total: 500 * 1024 ** 3, percent: 44 },
    { path: "/data", used: 100 * 1024 ** 3, total: 1000 * 1024 ** 3, percent: 10 },
  ],
};

const localPc = (patch: Partial<Machine> = {}): Machine =>
  ({ id: "local", kind: "local", name: "Desk", enabled: true, state: "connected", snapshot: null, error: null, action_required: null, remote_ovis: null, ...patch }) as unknown as Machine;

const actions = new Proxy({}, { get: () => () => {} }) as AppActions;
const activity = { seqs: () => new Map<string, number>(), status: () => undefined };

describe("PC load details and phone drawer visibility (#3447 item 1)", () => {
  let page: Page;
  const browserGlobals = ["HTMLElement", "Element", "Node", "Event", "CustomEvent", "MouseEvent", "KeyboardEvent", "PointerEvent", "CSS", "localStorage", "requestAnimationFrame", "cancelAnimationFrame"] as const;
  const saved = new Map(browserGlobals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  let width = 1440;
  let coarse = false;
  let listeners: Array<{ query: string; fn: (event: { matches: boolean }) => void }> = [];

  const matchesQuery = (query: string): boolean =>
    query === "(max-width: 768px)" ? width <= 768
      : query === "(pointer: coarse)" ? coarse
      : false;

  const setViewport = async (nextWidth: number, nextCoarse: boolean): Promise<void> => {
    width = nextWidth;
    coarse = nextCoarse;
    await act(async () => {
      for (const entry of [...listeners]) entry.fn({ matches: matchesQuery(entry.query) });
    });
  };

  beforeEach(() => {
    width = 1440;
    coarse = false;
    listeners = [];
    page = openPage("http://localhost:7317/");
    Object.defineProperties(page.window, {
      matchMedia: {
        configurable: true,
        writable: true,
        value: (query: string) => ({
          get matches() { return matchesQuery(query); },
          media: query,
          addEventListener(_type: string, fn: (event: { matches: boolean }) => void) { listeners.push({ query, fn }); },
          removeEventListener(_type: string, fn: (event: { matches: boolean }) => void) { listeners = listeners.filter((entry) => entry.fn !== fn); },
        }),
      },
      innerWidth: { configurable: true, get: () => width },
      innerHeight: { configurable: true, value: 900 },
      requestAnimationFrame: { configurable: true, value: () => 1 },
      cancelAnimationFrame: { configurable: true, value: () => {} },
    });
    Object.defineProperty(page.window.document, "visibilityState", { configurable: true, value: "visible" });
    for (const key of browserGlobals) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: page.window[key] });
  });

  afterEach(async () => {
    await page.close();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });

  const mockSystem = () => {
    const urls: string[] = [];
    const pending: Promise<void>[] = [];
    const spy = spyOn(globalThis, "fetch").mockImplementation(((input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      const res = url.includes("/system")
        ? new Response(JSON.stringify(REPORT), { status: 200, headers: { "content-type": "application/json" } })
        : new Response(JSON.stringify({}), { status: 404, headers: { "content-type": "application/json" } });
      const read = res.json.bind(res);
      const parsed = Promise.withResolvers<void>();
      res.json = () => read().finally(() => parsed.resolve());
      pending.push(parsed.promise);
      return Promise.resolve(res);
    }) as typeof fetch);
    const settle = async () => {
      await act(async () => {
        while (pending.length > 0) await Promise.all(pending.splice(0));
      });
    };
    return { urls, settle, restore: () => spy.mockRestore() };
  };

  it("opens detailed PC load (memory bytes, load averages, uptime, disks) from the desktop status bar and closes on Escape or outside press", async () => {
    const api = mockSystem();
    try {
      await page.render(createElement(SettingsProvider, null,
        createElement(StatusBar, {
          machineId: "local",
          workspaceId: "w1",
          machine: "Desk",
          place: "ovis",
          path: "/home/dev/ovis",
          session: null,
          pcLoad: createElement(PcLoadStatus, { machine: localPc() }),
          watching: false,
          waiting: 0,
          onNextWaiting: null,
          connection: "live",
          connectionWord: "Connected",
        })));
      await api.settle();

      const trigger = page.one<HTMLButtonElement>("button.status-bar-load");
      expect(trigger.textContent).toBe("CPU 20% · Memory 38% · Disk 44%");
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      expect(page.container.querySelector('[role="dialog"]')).toBeNull();

      await act(async () => { trigger.click(); });
      expect(trigger.getAttribute("aria-expanded")).toBe("true");
      const popover = page.one<HTMLElement>('[role="dialog"]');
      expect(popover.textContent).toContain("Desk");
      expect(popover.textContent).toContain("12 GB / 32 GB");
      expect(popover.textContent).toContain("1.25 · 0.90 · 0.75");
      expect(popover.textContent).toContain("8 cores");
      expect(popover.textContent).toContain("1d 1h");
      expect(popover.textContent).toContain("220 GB / 500 GB");
      expect(popover.textContent).toContain("/data");
      expect(popover.textContent).toContain("100 GB / 1000 GB");
      expect(popover.querySelectorAll('[role="meter"]')).toHaveLength(2);

      await act(async () => {
        page.window.dispatchEvent(new page.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      });
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      expect(page.container.querySelector('[role="dialog"]')).toBeNull();
      expect(page.window.document.activeElement).toBe(trigger as never);

      await act(async () => { trigger.click(); });
      expect(page.container.querySelector('[role="dialog"]')).not.toBeNull();
      await act(async () => {
        page.window.document.body.dispatchEvent(new page.window.PointerEvent("pointerdown", { bubbles: true }));
      });
      expect(page.container.querySelector('[role="dialog"]')).toBeNull();
    } finally {
      api.restore();
    }
  });

  it("shows PC load with expandable details in the phone drawer footer when enabled, and hides it when off or on desktop", async () => {
    const api = mockSystem();
    try {
      // Desktop: MachineSidebar footer does not duplicate status bar PC load or poll /api/system
      width = 1440;
      await page.render(createElement(SettingsProvider, null,
        createElement(MachineSidebar, {
          machines: [localPc()],
          selectedMachineId: "local",
          selectedPaneId: null,
          activity,
          actions,
          drawerOpen: false,
          onSelect: () => {},
          onNew: () => {},
          onSetup: () => {},
          onUsageLogin: () => {},
        })));
      await api.settle();
      expect(api.urls.filter((url) => url.includes("/system"))).toHaveLength(0);
      expect(page.container.querySelector(".sidebar-footer .pc-load")).toBeNull();

      // Phone with closed drawer: does not poll until opened
      await setViewport(390, true);
      await page.render(createElement(SettingsProvider, null,
        createElement(MachineSidebar, {
          machines: [localPc()],
          selectedMachineId: "local",
          selectedPaneId: null,
          activity,
          actions,
          drawerOpen: false,
          onSelect: () => {},
          onNew: () => {},
          onSetup: () => {},
          onUsageLogin: () => {},
        })));
      await api.settle();
      expect(api.urls.filter((url) => url.includes("/system"))).toHaveLength(0);

      // Phone with open drawer: shows PC load inside .sidebar-footer-row (keeping .sidebar-footer to one row)
      await page.render(createElement(SettingsProvider, null,
        createElement(MachineSidebar, {
          machines: [localPc()],
          selectedMachineId: "local",
          selectedPaneId: null,
          activity,
          actions,
          drawerOpen: true,
          onSelect: () => {},
          onNew: () => {},
          onSetup: () => {},
          onUsageLogin: () => {},
        })));
      await api.settle();

      const trigger = page.one<HTMLButtonElement>(".sidebar-footer-row .pc-load button");
      expect(trigger.textContent).toBe("CPU 20% · Memory 38% · Disk 44%");
      // .sidebar-footer direct children stay limited to .sidebar-footer-row, and direct buttons to Settings
      expect([...page.one(".sidebar-footer").children].map((node) => node.className)).toEqual(["sidebar-footer-row"]);
      expect([...page.one(".sidebar-footer-row").children].filter((node) => node.tagName === "BUTTON")).toHaveLength(1);

      await act(async () => { trigger.click(); });
      const popover = page.one<HTMLElement>('.sidebar-footer [role="dialog"]');
      expect(popover.textContent).toContain("12 GB / 32 GB");
      expect(popover.textContent).toContain("1.25 · 0.90 · 0.75");
      expect(popover.textContent).toContain("1d 1h");
      expect(popover.textContent).toContain("/data");

      // Turning PC load off removes it from the phone drawer
      await page.render(null);
      page.window.localStorage.setItem("ovis:pc-load", "false");
      const beforeOff = api.urls.filter((url) => url.includes("/system")).length;
      await page.render(createElement(SettingsProvider, null,
        createElement(MachineSidebar, {
          machines: [localPc()],
          selectedMachineId: "local",
          selectedPaneId: null,
          activity,
          actions,
          drawerOpen: true,
          onSelect: () => {},
          onNew: () => {},
          onSetup: () => {},
          onUsageLogin: () => {},
        })));
      await api.settle();
      expect(api.urls.filter((url) => url.includes("/system")).length).toBe(beforeOff);
      expect(page.container.querySelector(".sidebar-footer .pc-load")).toBeNull();
    } finally {
      api.restore();
    }
  });
});

describe("desktop palette button visibility (#3447 item 5a)", () => {
  let page: Page;

  beforeEach(() => {
    page = openPage("http://localhost:7317/");
  });

  afterEach(async () => {
    await page.close();
  });

  it("keeps .palette-button visible on desktop when the sidebar is open, while staying hidden on phones", () => {
    const styles = readFileSync(join(import.meta.dir, "..", "styles.css"), "utf8");
    const sidebarCss = readFileSync(join(import.meta.dir, "Sidebar.css"), "utf8");
    const styleEl = page.window.document.createElement("style");
    styleEl.textContent = `${styles}\n${sidebarCss}`;
    page.window.document.head.appendChild(styleEl);

    page.container.innerHTML = `
      <div class="app">
        <header class="app-header is-zoned">
          <div class="header-side">
            <span class="brand">Ovis</span>
            <button type="button" id="drawer-toggle" class="icon-button drawer-toggle"></button>
            <button type="button" class="icon-button new-workspace-button"></button>
            <button type="button" class="icon-button palette-button"></button>
            <button type="button" class="icon-button header-desktop-only sidebar-toggle"></button>
          </div>
        </header>
      </div>
    `;
    const palette = page.one<HTMLButtonElement>(".palette-button");
    const app = page.one<HTMLDivElement>(".app");

    // Desktop (1440px) with sidebar open: palette button must stay visible
    page.window.happyDOM.setViewport({ width: 1440, height: 900 });
    expect(getComputedStyle(palette).display).not.toBe("none");

    // Desktop (1440px) with sidebar collapsed: palette button stays visible
    app.classList.add("sidebar-collapsed");
    expect(getComputedStyle(palette).display).not.toBe("none");

    // Phone (390px): palette button stays hidden in header (lives in More sheet)
    app.classList.remove("sidebar-collapsed");
    page.window.happyDOM.setViewport({ width: 390, height: 844 });
    expect(getComputedStyle(palette).display).toBe("none");
  });
});

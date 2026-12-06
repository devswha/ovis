import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, mock, spyOn } from "bun:test";
import { act, useCallback, useRef, useState } from "react";

import type { PairedDevice } from "../../shared/access.ts";
import type { Machine } from "../../shared/machines.ts";
import type { HerdrPane, RelayStatus } from "../../shared/protocol.ts";
import { SEOUL_RELAY } from "../../shared/relay-regions.ts";
import { openPage, type Page } from "../lib/page.fixture.ts";
import { SettingsProvider } from "../lib/settings.ts";
import { useSheetSwipe } from "../lib/sheets.ts";
import { DEVICES_CHANGED_EVENT } from "../lib/useRelay.ts";
import { DevicesPanel } from "./DevicesPanel.tsx";
import { RelayOrbitMap } from "./RelayOrbitMap.tsx";
import { SettingsQuery } from "./SettingsControls.tsx";

const pane = (agent: string, status: HerdrPane["agent_status"]): HerdrPane => ({
  pane_id: `${agent}-${status}`,
  workspace_id: "ws-1",
  tab_id: "tab-1",
  terminal_id: "term-1",
  focused: false,
  revision: 1,
  agent,
  display_agent: agent,
  agent_status: status,
});

const localPc = { id: "local", kind: "local", name: "home-server", enabled: true, state: "connected", snapshot: null, error: null } as unknown as Machine;
const gpuPc = {
  id: "gpu-box",
  kind: "relay",
  name: "gpu-box",
  enabled: true,
  state: "connected",
  route: "relay",
  relay: { server_id: "a".repeat(32), relay: SEOUL_RELAY },
  snapshot: { workspaces: [], panes: [pane("Claude", "working")] },
  error: null,
} as unknown as Machine;

const iphone: PairedDevice = {
  id: "dev-iphone",
  label: "iPhone 16",
  role: "drive",
  created_at: "2026-12-01T00:00:00Z",
  last_seen_at: "2026-12-06T00:00:00Z",
  current: true,
  via_relay: true,
  connection: { route: "relay", relay: SEOUL_RELAY, rtt_ms: 22, since: "2026-12-06T00:00:00Z" },
};

const relayStatus: RelayStatus = {
  phase: "online",
  relay: SEOUL_RELAY,
  app: "https://app.ovis.sh",
  sessions: 2,
  blocked: null,
  error: null,
};

const STYLES_CSS = readFileSync(join(import.meta.dir, "..", "styles.css"), "utf8");
const SETTINGS_DIALOG_CSS = readFileSync(join(import.meta.dir, "SettingsDialog.css"), "utf8");
const ORBIT_MAP_CSS = readFileSync(join(import.meta.dir, "RelayOrbitMap.css"), "utf8");

function installStyles(...sheets: string[]) {
  const style = document.createElement("style");
  style.textContent = sheets.join("\n");
  document.head.appendChild(style);
  return style;
}

function resolveCssInt(value: string): number {
  const plain = Number(value);
  if (Number.isFinite(plain)) return plain;
  // happy-dom resolves var(--z-modal) inside calc(...) without folding the arithmetic.
  const sum = /^calc\(\s*(-?\d+)\s*\+\s*(-?\d+)\s*\)$/.exec(value.trim());
  if (sum) return Number(sum[1]) + Number(sum[2]);
  return Number.NaN;
}

const DOM_GLOBALS = ["Element", "HTMLElement", "SVGElement", "requestAnimationFrame"] as const;
let page: Page;
let savedGlobals: Map<string, PropertyDescriptor | undefined>;

beforeEach(() => {
  page = openPage();
  savedGlobals = new Map(DOM_GLOBALS.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  for (const name of DOM_GLOBALS) {
    const value = name === "requestAnimationFrame" ? page.window.requestAnimationFrame.bind(page.window) : page.window[name];
    Object.defineProperty(globalThis, name, { configurable: true, value });
  }
});

afterEach(async () => {
  await page.close();
  for (const [name, descriptor] of savedGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

it("renders nothing when only this PC exists with no paired devices or remote PCs", async () => {
  await page.render(
    <SettingsProvider>
      <RelayOrbitMap
        machines={[localPc]}
        devices={[]}
        relayStatus={relayStatus}
        watching={false}
        guest={false}
        selectedTarget={null}
        onSelectTarget={() => {}}
      />
    </SettingsProvider>,
  );
  expect(document.querySelector('[data-testid="relay-orbit-map"]')).toBeNull();
});

it("renders calm by default and reveals outer agent nodes when Agents & motion is toggled", async () => {
  await page.render(
    <SettingsProvider>
      <RelayOrbitMap
        machines={[localPc, gpuPc]}
        devices={[iphone]}
        relayStatus={relayStatus}
        watching={false}
        guest={false}
        selectedTarget={null}
        onSelectTarget={() => {}}
      />
    </SettingsProvider>,
  );
  expect(document.querySelector('[data-testid="relay-orbit-map"]')).not.toBeNull();
  expect(document.querySelectorAll("[data-orbit-node]")).toHaveLength(2);
  expect(document.querySelectorAll(".relay-orbit-agent-circle")).toHaveLength(0);

  const toggle = document.querySelector<HTMLInputElement>(".relay-orbit-toggle input")!;
  expect(toggle.checked).toBe(false);
  await act(async () => { toggle.click(); });
  expect(toggle.checked).toBe(true);
  expect(document.querySelectorAll(".relay-orbit-agent-circle")).toHaveLength(1);
});

it("activates nodes via standalone click, pointer tap, or keyboard, and suppresses post-drag click", async () => {
  const selected = mock(() => {});
  await page.render(
    <SettingsProvider>
      <RelayOrbitMap
        machines={[localPc, gpuPc]}
        devices={[iphone]}
        relayStatus={relayStatus}
        watching={false}
        guest={false}
        selectedTarget={null}
        onSelectTarget={selected}
      />
    </SettingsProvider>,
  );

  const node = document.querySelector<SVGGElement>('[data-orbit-node="machine:gpu-box"]')!;

  // Standalone click (e.g., assistive tech invoking click() directly without pointer events).
  await act(async () => {
    node.dispatchEvent(new page.window.MouseEvent("click", { bubbles: true }) as unknown as Event);
  });
  expect(selected).toHaveBeenCalledTimes(1);
  expect(selected).toHaveBeenLastCalledWith({ kind: "machine", id: "gpu-box" });

  // Pointer tap (pointerdown -> pointerup -> browser click): selects once, not twice.
  selected.mockClear();
  await act(async () => {
    node.dispatchEvent(new page.window.PointerEvent("pointerdown", { button: 0, pointerId: 1, clientX: 100, clientY: 100, bubbles: true }) as unknown as Event);
    node.dispatchEvent(new page.window.PointerEvent("pointerup", { button: 0, pointerId: 1, clientX: 101, clientY: 101, bubbles: true }) as unknown as Event);
    node.dispatchEvent(new page.window.MouseEvent("click", { bubbles: true }) as unknown as Event);
  });
  expect(selected).toHaveBeenCalledTimes(1);

  // Pointer drag past slop followed by synthetic click: suppresses selection.
  selected.mockClear();
  await act(async () => {
    node.dispatchEvent(new page.window.PointerEvent("pointerdown", { button: 0, pointerId: 2, clientX: 100, clientY: 100, bubbles: true }) as unknown as Event);
    node.dispatchEvent(new page.window.PointerEvent("pointermove", { button: 0, pointerId: 2, clientX: 140, clientY: 100, bubbles: true }) as unknown as Event);
    node.dispatchEvent(new page.window.PointerEvent("pointerup", { button: 0, pointerId: 2, clientX: 140, clientY: 100, bubbles: true }) as unknown as Event);
    node.dispatchEvent(new page.window.MouseEvent("click", { bubbles: true }) as unknown as Event);
  });
  expect(selected).toHaveBeenCalledTimes(0);

  // A subsequent standalone click still selects once (drag suppression never leaks).
  await act(async () => {
    node.dispatchEvent(new page.window.MouseEvent("click", { bubbles: true }) as unknown as Event);
  });
  expect(selected).toHaveBeenCalledTimes(1);

  // Keyboard Enter and Space each activate once.
  selected.mockClear();
  await act(async () => {
    node.dispatchEvent(new page.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }) as unknown as Event);
    node.dispatchEvent(new page.window.KeyboardEvent("keydown", { key: " ", bubbles: true }) as unknown as Event);
  });
  expect(selected).toHaveBeenCalledTimes(2);
});

it("displays the inspector, and opens/closes fullscreen above Settings over a preview", async () => {
  installStyles(STYLES_CSS, SETTINGS_DIALOG_CSS, ORBIT_MAP_CSS);
  await page.render(
    <SettingsProvider>
      <div className="modal-scrim settings-over-preview" data-testid="settings-scrim">
        <RelayOrbitMap
          machines={[localPc, gpuPc]}
          devices={[iphone]}
          relayStatus={relayStatus}
          watching={false}
          guest={false}
          selectedTarget={{ kind: "device", id: "dev-iphone" }}
          onSelectTarget={() => {}}
        />
      </div>
    </SettingsProvider>,
  );
  const inspector = document.querySelector('[data-testid="orbit-inspector"]');
  expect(inspector?.textContent).toContain("iPhone 16");
  expect(inspector?.textContent).toContain("22 ms");

  const expand = document.querySelector<HTMLButtonElement>('button[aria-label="Expand map"]')!;
  await act(async () => { expand.click(); });
  const fullscreen = document.querySelector<HTMLElement>('[data-testid="relay-orbit-fullscreen"]')!;
  expect(fullscreen).not.toBeNull();

  // Fullscreen must sit above .settings-over-preview so Settings never traps its close button.
  const scrim = document.querySelector<HTMLElement>('[data-testid="settings-scrim"]')!;
  const scrimZ = resolveCssInt(window.getComputedStyle(scrim).zIndex);
  const fullscreenZ = resolveCssInt(window.getComputedStyle(fullscreen).zIndex);
  expect(Number.isFinite(scrimZ)).toBe(true);
  expect(Number.isFinite(fullscreenZ)).toBe(true);
  expect(fullscreenZ).toBeGreaterThan(scrimZ);

  await act(async () => {
    window.dispatchEvent(new page.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }) as unknown as Event);
  });
  expect(document.querySelector('[data-testid="relay-orbit-fullscreen"]')).toBeNull();
});

it("does not draw direct edges or ready dots for unverified devices and reconnecting PCs", async () => {
  const reconnectingPc = {
    id: "ssh-1",
    kind: "ssh",
    name: "build-box",
    enabled: true,
    state: "reconnecting",
    snapshot: null,
    error: null,
  } as unknown as Machine;
  const oldBrowser: PairedDevice = {
    id: "dev-chrome",
    label: "Chrome",
    role: "drive",
    created_at: "2026-10-01T00:00:00Z",
    last_seen_at: "2026-11-01T00:00:00Z",
    current: false,
  };
  const withheldPhone: PairedDevice = {
    id: "dev-watch-phone",
    label: "iPhone · Safari",
    role: "drive",
    created_at: "2026-12-01T00:00:00Z",
    last_seen_at: "2026-12-05T00:00:00Z",
    current: false,
    via_relay: true,
  };
  await page.render(
    <SettingsProvider>
      <RelayOrbitMap
        machines={[localPc, reconnectingPc]}
        devices={[oldBrowser, withheldPhone]}
        relayStatus={relayStatus}
        watching
        guest={false}
        selectedTarget={{ kind: "device", id: "dev-chrome" }}
        onSelectTarget={() => {}}
      />
    </SettingsProvider>,
  );

  expect(document.querySelector(".relay-orbit-summary")?.textContent).toBe("0 of 3 connected");
  expect(document.querySelectorAll(".relay-orbit-edge.is-direct")).toHaveLength(0);
  expect(document.querySelectorAll(".relay-orbit-edge.is-unknown")).toHaveLength(2);
  expect(document.querySelectorAll(".relay-orbit-edge.is-checking")).toHaveLength(1);
  expect(document.querySelectorAll('.relay-orbit-status[data-state="ready"]')).toHaveLength(0);
  const inspector = document.querySelector('[data-testid="orbit-inspector"]')!;
  expect(inspector.textContent).toContain("Last seen");
  expect(inspector.querySelector(".status-dot")).toBeNull();
});

it("allows vertical touch scrolling on the SVG background and keeps wrappers from trapping overscroll inside a modal sheet", async () => {
  installStyles(STYLES_CSS, ORBIT_MAP_CSS);
  await page.render(
    <SettingsProvider>
      <div className="modal-scrim">
        <div className="modal">
          <div className="modal-body">
            <RelayOrbitMap
              machines={[localPc, gpuPc]}
              devices={[iphone]}
              relayStatus={relayStatus}
              watching={false}
              guest={false}
              selectedTarget={null}
              onSelectTarget={() => {}}
            />
          </div>
        </div>
      </div>
    </SettingsProvider>,
  );
  const card = document.querySelector<HTMLElement>(".relay-orbit-card")!;
  const stage = document.querySelector<HTMLElement>(".relay-orbit-stage")!;
  const svg = document.querySelector<SVGSVGElement>(".relay-orbit-svg")!;
  const node = document.querySelector<SVGGElement>('[data-orbit-node="machine:gpu-box"]')!;
  expect(window.getComputedStyle(card).overflow).toBe("clip");
  expect(window.getComputedStyle(stage).overflow).toBe("clip");
  expect(window.getComputedStyle(card).overscrollBehaviorY).toBe("auto");
  expect(window.getComputedStyle(stage).overscrollBehaviorY).toBe("auto");
  expect(window.getComputedStyle(svg).touchAction).toBe("pan-y pinch-zoom");
  expect(window.getComputedStyle(node).touchAction).toBe("none");
  expect(node.getAttribute("data-sheet-stroke")).toBe("own");
});

it("resumes returning a dragged node to its orbit if tapped mid-animation, while still selecting it once", async () => {
  const frames: FrameRequestCallback[] = [];
  const origRaf = window.requestAnimationFrame;
  const origCaf = window.cancelAnimationFrame;
  let rafId = 0;
  window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
    frames.push(cb);
    return ++rafId;
  }) as typeof window.requestAnimationFrame;
  window.cancelAnimationFrame = (() => {}) as typeof window.cancelAnimationFrame;

  const selected = mock(() => {});
  try {
    await page.render(
      <SettingsProvider>
        <RelayOrbitMap
          machines={[localPc, gpuPc]}
          devices={[iphone]}
          relayStatus={relayStatus}
          watching={false}
          guest={false}
          selectedTarget={null}
          onSelectTarget={selected}
        />
      </SettingsProvider>,
    );
    const node = document.querySelector<SVGGElement>('[data-orbit-node="machine:gpu-box"]')!;
    const restTransform = node.getAttribute("transform")!;

    // Drag the node off its orbit and release to start the spring return.
    await act(async () => {
      node.dispatchEvent(new page.window.PointerEvent("pointerdown", { button: 0, pointerId: 10, clientX: 100, clientY: 100, bubbles: true }) as unknown as Event);
      node.dispatchEvent(new page.window.PointerEvent("pointermove", { button: 0, pointerId: 10, clientX: 160, clientY: 100, bubbles: true }) as unknown as Event);
      node.dispatchEvent(new page.window.PointerEvent("pointerup", { button: 0, pointerId: 10, clientX: 160, clientY: 100, bubbles: true }) as unknown as Event);
      node.dispatchEvent(new page.window.MouseEvent("click", { bubbles: true }) as unknown as Event);
    });
    expect(selected).toHaveBeenCalledTimes(0);
    expect(node.getAttribute("transform")).not.toBe(restTransform);

    // Run one animation frame so it is mid-return, then tap without moving.
    let now = 16;
    await act(async () => { frames.shift()?.(now); });
    expect(node.getAttribute("transform")).not.toBe(restTransform);

    await act(async () => {
      node.dispatchEvent(new page.window.PointerEvent("pointerdown", { button: 0, pointerId: 11, clientX: 140, clientY: 100, bubbles: true }) as unknown as Event);
      node.dispatchEvent(new page.window.PointerEvent("pointerup", { button: 0, pointerId: 11, clientX: 140, clientY: 100, bubbles: true }) as unknown as Event);
      node.dispatchEvent(new page.window.MouseEvent("click", { bubbles: true }) as unknown as Event);
    });
    expect(selected).toHaveBeenCalledTimes(1);

    // Advance frames until the resumed spring settles completely back at rest.
    for (let i = 0; i < 200 && frames.length > 0; i++) {
      now += 16;
      const next = frames.shift()!;
      await act(async () => { next(now); });
    }
    expect(node.getAttribute("transform")).toBe(restTransform);

    // Overlapping second touch on another node while dragging the first must NOT strand the first node.
    const secondNode = document.querySelector<SVGGElement>('[data-orbit-node="device:dev-iphone"]')!;
    const secondRest = secondNode.getAttribute("transform")!;
    await act(async () => {
      node.dispatchEvent(new page.window.PointerEvent("pointerdown", { button: 0, pointerId: 20, clientX: 100, clientY: 100, bubbles: true }) as unknown as Event);
      node.dispatchEvent(new page.window.PointerEvent("pointermove", { button: 0, pointerId: 20, clientX: 160, clientY: 100, bubbles: true }) as unknown as Event);
      secondNode.dispatchEvent(new page.window.PointerEvent("pointerdown", { button: 0, pointerId: 21, clientX: 50, clientY: 50, bubbles: true }) as unknown as Event);
      secondNode.dispatchEvent(new page.window.PointerEvent("pointermove", { button: 0, pointerId: 21, clientX: 90, clientY: 50, bubbles: true }) as unknown as Event);
      node.dispatchEvent(new page.window.PointerEvent("pointerup", { button: 0, pointerId: 20, clientX: 160, clientY: 100, bubbles: true }) as unknown as Event);
      secondNode.dispatchEvent(new page.window.PointerEvent("pointerup", { button: 0, pointerId: 21, clientX: 90, clientY: 50, bubbles: true }) as unknown as Event);
    });
    expect(secondNode.getAttribute("transform")).toBe(secondRest);
    for (let i = 0; i < 200 && frames.length > 0; i++) {
      now += 16;
      const next = frames.shift()!;
      await act(async () => { next(now); });
    }
    expect(node.getAttribute("transform")).toBe(restTransform);
  } finally {
    window.requestAnimationFrame = origRaf;
    window.cancelAnimationFrame = origCaf;
  }
});

it("does not reopen fullscreen when the roster empties and later regains a node", async () => {
  const renderMap = (machines: readonly Machine[]) => page.render(
    <SettingsProvider>
      <RelayOrbitMap
        machines={machines}
        devices={[]}
        relayStatus={relayStatus}
        watching={false}
        guest={false}
        selectedTarget={null}
        onSelectTarget={() => {}}
      />
    </SettingsProvider>,
  );

  await renderMap([localPc, gpuPc]);
  const expand = document.querySelector<HTMLButtonElement>('button[aria-label="Expand map"]')!;
  await act(async () => { expand.click(); });
  expect(document.querySelector('[data-testid="relay-orbit-fullscreen"]')).not.toBeNull();

  // Sole remote PC disappears -> map and fullscreen unmount.
  await renderMap([localPc]);
  expect(document.querySelector('[data-testid="relay-orbit-map"]')).toBeNull();
  expect(document.querySelector('[data-testid="relay-orbit-fullscreen"]')).toBeNull();

  // Remote PC returns -> map renders inline, never hijacking focus with fullscreen.
  await renderMap([localPc, gpuPc]);
  expect(document.querySelector('[data-testid="relay-orbit-map"]')).not.toBeNull();
  expect(document.querySelector('[data-testid="relay-orbit-fullscreen"]')).toBeNull();
});

it("does not dismiss a swipe-enabled phone Settings sheet when dragging an orbit node downward", async () => {
  installStyles(STYLES_CSS, ORBIT_MAP_CSS);
  const origMatchMedia = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query === "(max-width: 640px)",
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;

  const dismissed = mock(() => {});
  function PhoneSheetHarness() {
    const surface = useRef<HTMLElement>(null);
    useSheetSwipe(surface, dismissed);
    return (
      <div className="modal-scrim">
        <section ref={surface} className="modal settings-dialog" data-testid="phone-sheet">
          <header className="modal-header" data-testid="sheet-head">Settings</header>
          <div className="modal-body">
            <RelayOrbitMap
              machines={[localPc, gpuPc]}
              devices={[iphone]}
              relayStatus={relayStatus}
              watching={false}
              guest={false}
              selectedTarget={null}
              onSelectTarget={() => {}}
            />
          </div>
        </section>
      </div>
    );
  }

  try {
    await page.render(<SettingsProvider><PhoneSheetHarness /></SettingsProvider>);
    const sheet = document.querySelector<HTMLElement>('[data-testid="phone-sheet"]')!;
    sheet.getBoundingClientRect = () => ({ left: 0, top: 0, right: 390, bottom: 500, width: 390, height: 500, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    sheet.getAnimations = () => [];
    sheet.parentElement!.getAnimations = () => [];

    const touchEvent = (type: string, clientX: number, clientY: number) => {
      const ev = new page.window.Event(type, { bubbles: true, cancelable: true }) as unknown as TouchEvent;
      Object.defineProperty(ev, "touches", { value: type === "touchend" ? [] : [{ clientX, clientY }] });
      return ev;
    };

    // Dragging down 220px starting on an SVG circle inside an orbit node must NOT move or dismiss Settings.
    const circle = document.querySelector<SVGCircleElement>('[data-orbit-node="machine:gpu-box"] circle')!;
    await act(async () => {
      circle.dispatchEvent(touchEvent("touchstart", 180, 120));
      circle.dispatchEvent(touchEvent("touchmove", 180, 340));
      circle.dispatchEvent(touchEvent("touchend", 180, 340));
    });
    expect(dismissed).toHaveBeenCalledTimes(0);
    expect(sheet.style.transform).toBe("");

    // Control check: the same downward swipe on the sheet header DOES dismiss Settings.
    const head = document.querySelector<HTMLElement>('[data-testid="sheet-head"]')!;
    await act(async () => {
      head.dispatchEvent(touchEvent("touchstart", 180, 20));
      head.dispatchEvent(touchEvent("touchmove", 180, 260));
      head.dispatchEvent(touchEvent("touchend", 180, 260));
    });
    expect(dismissed).toHaveBeenCalledTimes(1);
  } finally {
    window.matchMedia = origMatchMedia;
  }
});

it("marks cached device connections unverified in both map and list on refresh failure, guards overlapping responses, and restores on recovery", async () => {
  const lanPhone: PairedDevice = {
    id: "dev-lan",
    label: "iPhone · Safari",
    role: "drive",
    created_at: "2026-12-01T00:00:00Z",
    last_seen_at: "2026-12-06T00:59:30Z",
    current: true,
    via_relay: true,
    connection: { route: "lan", rtt_ms: 4, since: "2026-12-06T00:00:00Z" },
  };
  const pending: Array<{ resolve: (r: Response) => void; reject: (e: Error) => void }> = [];
  const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    if (url.pathname.endsWith("/api/devices")) {
      return new Promise<Response>((resolve, reject) => { pending.push({ resolve, reject }); });
    }
    return new Response(null, { status: 404 });
  }, { preconnect: globalThis.fetch.preconnect }));

  function DevicesOrbitHarness() {
    const [roster, setRoster] = useState<{ readonly list: readonly PairedDevice[]; readonly fresh: boolean }>({ list: [], fresh: true });
    const onDevices = useCallback((list: readonly PairedDevice[], fresh: boolean) => setRoster({ list, fresh }), []);
    return (
      <>
        <RelayOrbitMap
          machines={[localPc]}
          devices={roster.list}
          devicesFresh={roster.fresh}
          relayStatus={relayStatus}
          watching={false}
          guest={false}
          selectedTarget={null}
          onSelectTarget={() => {}}
        />
        <DevicesPanel auth={null} onDevices={onDevices} />
      </>
    );
  }

  try {
    await page.render(<SettingsProvider><DevicesOrbitHarness /></SettingsProvider>);
    // Initial read succeeds.
    await act(async () => {
      pending.shift()!.resolve(Response.json({ devices: [lanPhone] }));
      await Promise.resolve();
      await Promise.resolve();
    });

    const row = () => document.querySelector<HTMLLIElement>('[data-device="dev-lan"]')!;
    expect(document.querySelector(".relay-orbit-summary")?.textContent).toBe("1 of 1 connected");
    expect(document.querySelectorAll(".relay-orbit-edge.is-direct")).toHaveLength(1);
    expect(document.querySelectorAll('.relay-orbit-status[data-state="ready"]')).toHaveLength(1);
    expect(row().textContent).toContain("Same Wi-Fi, direct");
    expect(row().textContent).toContain("4 ms");

    // Overlapping refreshes: start older (reqA) and newer (reqB); newer fails first, then older resolves.
    await act(async () => {
      window.dispatchEvent(new page.window.Event(DEVICES_CHANGED_EVENT) as unknown as Event);
      window.dispatchEvent(new page.window.Event(DEVICES_CHANGED_EVENT) as unknown as Event);
    });
    const reqA = pending.shift()!;
    const reqB = pending.shift()!;

    await act(async () => {
      reqB.reject(new Error("network down"));
      await Promise.resolve();
      await Promise.resolve();
    });
    // Both map and matching device row withdraw live claims while keeping the row visible.
    expect(document.querySelector('[data-orbit-node="device:dev-lan"]')).not.toBeNull();
    expect(document.querySelector(".relay-orbit-summary")?.textContent).toBe("0 of 1 connected");
    expect(document.querySelectorAll(".relay-orbit-edge.is-direct")).toHaveLength(0);
    expect(document.querySelectorAll(".relay-orbit-edge.is-unknown")).toHaveLength(1);
    expect(document.querySelectorAll('.relay-orbit-status[data-state="ready"]')).toHaveLength(0);
    expect(row().textContent).toContain("Last seen");
    expect(row().textContent).not.toContain("Same Wi-Fi, direct");

    // Resolving the older reqA MUST NOT restore live indicators over the newer failure.
    await act(async () => {
      reqA.resolve(Response.json({ devices: [lanPhone] }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(document.querySelector(".relay-orbit-summary")?.textContent).toBe("0 of 1 connected");
    expect(document.querySelectorAll(".relay-orbit-edge.is-direct")).toHaveLength(0);
    expect(row().textContent).not.toContain("Same Wi-Fi, direct");

    // Opposite overlap: start older (reqC) and newer (reqD); newer succeeds first, then older fails.
    await act(async () => {
      window.dispatchEvent(new page.window.Event(DEVICES_CHANGED_EVENT) as unknown as Event);
      window.dispatchEvent(new page.window.Event(DEVICES_CHANGED_EVENT) as unknown as Event);
    });
    const reqC = pending.shift()!;
    const reqD = pending.shift()!;

    await act(async () => {
      reqD.resolve(Response.json({ devices: [lanPhone] }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(document.querySelector(".relay-orbit-summary")?.textContent).toBe("1 of 1 connected");
    expect(document.querySelectorAll(".relay-orbit-edge.is-direct")).toHaveLength(1);
    expect(row().textContent).toContain("Same Wi-Fi, direct");

    // Older failure must NOT clobber the newer fresh response.
    await act(async () => {
      reqC.reject(new Error("late failure"));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(document.querySelector(".relay-orbit-summary")?.textContent).toBe("1 of 1 connected");
    expect(document.querySelectorAll(".relay-orbit-edge.is-direct")).toHaveLength(1);
    expect(row().textContent).toContain("Same Wi-Fi, direct");
  } finally {
    fetchSpy.mockRestore();
  }
});

it("does not strand DevicesPanel on Loading when a quiet refresh fails before initial load, and orders self-pairing behind newer failures", async () => {
  const pendingDevices: Array<{ resolve: (r: Response) => void; reject: (e: Error) => void }> = [];
  const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    if (url.pathname.endsWith("/api/devices")) {
      return new Promise<Response>((resolve, reject) => { pendingDevices.push({ resolve, reject }); });
    }
    if (url.pathname.endsWith("/api/devices/pair-code")) {
      return Response.json({ code: "123456", expires_at: "2099-01-01T00:00:00Z" });
    }
    if (url.pathname.endsWith("/api/devices/pair")) {
      return Response.json({ ok: true });
    }
    return new Response(null, { status: 404 });
  }, { preconnect: globalThis.fetch.preconnect }));

  const freshness: boolean[] = [];
  const authOpen = { via: "open", role: "drive" } as const;
  try {
    await page.render(
      <SettingsProvider>
        <DevicesPanel auth={authOpen as never} onDevices={(_list, fresh) => freshness.push(fresh)} />
      </SettingsProvider>,
    );
    // A quiet device-change refresh starts while the first load is still pending, and fails first.
    await act(async () => { window.dispatchEvent(new page.window.Event(DEVICES_CHANGED_EVENT) as unknown as Event); });
    const initialReq = pendingDevices.shift()!;
    const quietReq = pendingDevices.shift()!;

    await act(async () => {
      quietReq.reject(new Error("offline"));
      await Promise.resolve();
      await Promise.resolve();
    });
    // Panel must show an explicit error state rather than staying stuck on "Loading…".
    expect(document.body.textContent).not.toContain("Loading…");
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("offline");

    // Older initial load resolves after the newer failure -> ignored as stale.
    await act(async () => {
      initialReq.resolve(Response.json({ devices: [] }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(freshness.at(-1)).toBe(false);

    // Self-pairing starts; while its confirmation GET /api/devices is pending, a newer refresh fails.
    const pairBtn = document.querySelector<HTMLButtonElement>("button.btn-primary")!;
    await act(async () => {
      pairBtn.click();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    const pairConfirmReq = pendingDevices.shift()!;
    await act(async () => { window.dispatchEvent(new page.window.Event(DEVICES_CHANGED_EVENT) as unknown as Event); });
    const newerRefreshReq = pendingDevices.shift()!;

    await act(async () => {
      newerRefreshReq.reject(new Error("newer refresh failed"));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(freshness.at(-1)).toBe(false);

    // Resolving the older pairing confirmation still shows the paired notice, but MUST NOT mark the stale roster fresh.
    const selfDevice: PairedDevice = {
      id: "dev-self",
      label: "Chrome",
      role: "drive",
      created_at: "2026-12-06T00:00:00Z",
      last_seen_at: "2026-12-06T00:00:00Z",
      current: true,
    };
    await act(async () => {
      pairConfirmReq.resolve(Response.json({ devices: [selfDevice] }));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(document.body.textContent).toContain("Paired: Chrome.");
    expect(freshness.at(-1)).toBe(false);
  } finally {
    fetchSpy.mockRestore();
  }
});

it("stays visible inside Settings search results for matching keywords and device names, and hides on unrelated queries", async () => {
  installStyles(STYLES_CSS, SETTINGS_DIALOG_CSS, ORBIT_MAP_CSS);
  const renderSearch = (words: readonly string[]) => page.render(
    <SettingsProvider>
      <div className="settings-search-results">
        <p className="settings-search-empty">No settings match.</p>
        <section className="settings-search-page" data-testid="search-page">
          <SettingsQuery.Provider value={words}>
            <RelayOrbitMap
              machines={[localPc, gpuPc]}
              devices={[iphone]}
              relayStatus={relayStatus}
              watching={false}
              guest={false}
              selectedTarget={null}
              onSelectTarget={() => {}}
            />
          </SettingsQuery.Provider>
        </section>
      </div>
    </SettingsProvider>,
  );

  await renderSearch(["font", "size"]);
  expect(document.querySelector('[data-testid="relay-orbit-map"]')).toBeNull();

  for (const query of [["topology"], ["iphone", "16"]] as const) {
    await renderSearch(query);
    const results = document.querySelector<HTMLElement>(".settings-search-results")!;
    const card = document.querySelector<HTMLElement>('[data-testid="relay-orbit-map"]')!;
    const section = card.closest<HTMLElement>(".settings-section")!;
    const searchPage = document.querySelector<HTMLElement>('[data-testid="search-page"]')!;
    expect(card.hasAttribute("data-found")).toBe(true);
    expect(card.parentElement?.classList.contains("settings-card")).toBe(true);
    // Verify the exact :has() branches from SettingsDialog.css that keep the section and page visible
    // and suppress .settings-search-empty (happy-dom mis-evaluates comma-separated :not(:has(a, b))).
    expect(SETTINGS_DIALOG_CSS).toContain("> .settings-card > [data-found]");
    expect(section.matches(":has(> .settings-card > [data-found])")).toBe(true);
    expect(searchPage.matches(":has(> .settings-section > .settings-card > [data-found])")).toBe(true);
    expect(results.matches(":has(> .settings-search-page > .settings-section > .settings-card > [data-found])")).toBe(true);
  }
});

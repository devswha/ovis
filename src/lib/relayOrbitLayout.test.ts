import { describe, expect, it } from "bun:test";

import type { PairedDevice } from "../../shared/access.ts";
import type { Machine } from "../../shared/machines.ts";
import type { HerdrPane, RelayStatus } from "../../shared/protocol.ts";
import { GLOBAL_RELAY, SEOUL_RELAY } from "../../shared/relay-regions.ts";
import { translate } from "./i18n.ts";
import {
  buildOrbitModel,
  COMPACT_NODE_LIMIT,
  isDirectOrbitRoute,
  layoutOrbit,
  PULL_REACH,
  rubberBand,
  stepSpring,
  ZERO_VECTOR,
} from "./relayOrbitLayout.ts";

const t = (key: string, vars?: Record<string, string | number>) => translate("en", key, vars);

function makePane(agent: string, status: HerdrPane["agent_status"]): HerdrPane {
  return {
    pane_id: `${agent}-${status}`,
    workspace_id: "ws-1",
    tab_id: "tab-1",
    terminal_id: "term-1",
    focused: false,
    revision: 1,
    agent,
    display_agent: agent,
    agent_status: status,
  };
}

function makeMachine(partial: Partial<Machine> & Pick<Machine, "id" | "name" | "kind">): Machine {
  return {
    enabled: true,
    state: "connected",
    error: null,
    snapshot: null,
    ...partial,
  };
}

function makeDevice(partial: Partial<PairedDevice> & Pick<PairedDevice, "id" | "label">): PairedDevice {
  return {
    role: "drive",
    created_at: "2026-12-01T00:00:00Z",
    last_seen_at: "2026-12-01T00:00:00Z",
    current: false,
    ...partial,
  };
}

const onlineRelay: RelayStatus = {
  phase: "online",
  relay: SEOUL_RELAY,
  app: "https://app.ovis.sh",
  sessions: 2,
  blocked: null,
  error: null,
};

describe("relayOrbitLayout physics", () => {
  it("rubberBand keeps pulls strictly below reach and preserves zero", () => {
    expect(rubberBand(ZERO_VECTOR)).toEqual(ZERO_VECTOR);
    const far = rubberBand({ x: 500, y: 0 }, PULL_REACH);
    expect(far.x).toBeGreaterThan(PULL_REACH * 0.9);
    expect(far.x).toBeLessThan(PULL_REACH);
    expect(far.y).toBe(0);
  });

  it("stepSpring settles back to rest within bounded steps", () => {
    let spring: ReturnType<typeof stepSpring> = { offset: { x: 60, y: -40 }, velocity: ZERO_VECTOR };
    let steps = 0;
    while (spring !== null && steps < 300) {
      spring = stepSpring(spring, 1 / 60);
      steps += 1;
    }
    expect(spring).toBeNull();
    expect(steps).toBeGreaterThan(10);
    expect(steps).toBeLessThan(300);
  });
});

describe("buildOrbitModel", () => {
  it("builds nodes for paired devices and remote PCs, excluding local and hosted other-PC entries", () => {
    const machines: Machine[] = [
      makeMachine({ id: "local", name: "home-server", kind: "local" }),
      makeMachine({
        id: "gpu",
        name: "gpu-box",
        kind: "relay",
        route: "relay",
        relay: { server_id: "a".repeat(32), relay: SEOUL_RELAY },
        snapshot: {
          workspaces: [],
          panes: [makePane("Claude", "working"), makePane("Codex", "blocked")],
        } as unknown as Machine["snapshot"],
      }),
      makeMachine({
        id: "mbp",
        name: "macbook",
        kind: "relay",
        route: "direct",
        direct_via: "tailscale",
      }),
      // Hosted other-PC entries (otherPcServer) are omitted like MyPcRows does.
      makeMachine({ id: `shell-pc-${"b".repeat(32)}`, name: "elsewhere", kind: "relay" }),
    ];
    const devices: PairedDevice[] = [
      makeDevice({
        id: "d-phone",
        label: "iPhone · Safari",
        via_relay: true,
        current: true,
        connection: { route: "relay", relay: SEOUL_RELAY, rtt_ms: 22, since: "2026-12-06T00:00:00Z" },
      }),
      makeDevice({
        id: "d-off",
        label: "iPad · Safari",
        via_relay: true,
        last_seen_at: "2026-12-01T00:00:00Z",
      }),
    ];

    const model = buildOrbitModel({
      machines,
      devices,
      relayStatus: onlineRelay,
      watching: false,
      guest: false,
      t,
      now: Date.parse("2026-12-06T01:00:00Z"),
    });

    expect(model.center.label).toBe("home-server");
    expect(model.center.relayLabel).toBe("Seoul relay");
    expect(model.center.connectedCount).toBe(3);
    expect(model.center.totalCount).toBe(4);
    expect(model.center.working).toBe(1);
    expect(model.center.blocked).toBe(1);

    const gpu = model.nodes.find((node) => node.targetId === "gpu")!;
    expect(gpu.connected).toBe(true);
    expect(gpu.route).toBe("relay");
    expect(gpu.agents.map((a) => `${a.label}:${a.state}`)).toEqual(["Codex:blocked", "Claude:working"]);

    const phone = model.nodes.find((node) => node.targetId === "d-phone")!;
    expect(phone.connected).toBe(true);
    expect(phone.kind).toBe("phone");
    expect(phone.subtitle).toBe("Seoul relay · 22 ms");

    const oldIpad = model.nodes.find((node) => node.targetId === "d-off")!;
    expect(oldIpad.connected).toBe(false);
    expect(oldIpad.offline).toBe(true);
    expect(oldIpad.status).toBe("offline");
    expect(oldIpad.kind).toBe("tablet");
    expect(oldIpad.routeLabel).toContain("Offline · last seen");
  });

  it("does not count unverified devices or reconnecting PCs as connected, and preserves last-seen state", () => {
    const now = Date.parse("2026-12-06T01:00:00Z");
    const machines: Machine[] = [
      makeMachine({ id: "local", name: "Desk", kind: "local" }),
      makeMachine({ id: "ssh-1", name: "build-box", kind: "ssh", state: "reconnecting" }),
    ];
    const devices: PairedDevice[] = [
      // Month-old browser cookie pairing: no live session.
      makeDevice({ id: "d-browser", label: "Chrome", last_seen_at: "2026-11-01T00:00:00Z" }),
      // Phone whose live route is withheld from a Watch caller.
      makeDevice({ id: "d-phone", label: "iPhone · Safari", via_relay: true, last_seen_at: "2026-12-06T00:30:00Z" }),
    ];

    const watched = buildOrbitModel({
      machines,
      devices,
      relayStatus: { ...onlineRelay, relay: GLOBAL_RELAY },
      watching: true,
      guest: false,
      t,
      now,
    });

    expect(watched.center.connectedCount).toBe(0);
    expect(watched.center.totalCount).toBe(3);

    const browser = watched.nodes.find((node) => node.targetId === "d-browser")!;
    expect(browser.connected).toBe(false);
    expect(browser.offline).toBe(false);
    expect(browser.status).toBeNull();
    expect(browser.route).toBe("unknown");
    expect(isDirectOrbitRoute(browser.route)).toBe(false);
    expect(browser.subtitle).toMatch(/^Last seen /);
    expect(browser.routeLabel).toBe(browser.subtitle);

    const phone = watched.nodes.find((node) => node.targetId === "d-phone")!;
    expect(phone.connected).toBe(false);
    expect(phone.offline).toBe(false);
    expect(phone.status).toBeNull();
    expect(phone.route).toBe("unknown");
    expect(isDirectOrbitRoute(phone.route)).toBe(false);
    expect(phone.subtitle).toBe("Last seen 30 min ago");

    const ssh = watched.nodes.find((node) => node.targetId === "ssh-1")!;
    expect(ssh.connected).toBe(false);
    expect(ssh.offline).toBe(false);
    expect(ssh.status).toBe("checking");
    expect(ssh.route).toBe("unknown");
    expect(isDirectOrbitRoute(ssh.route)).toBe(false);
    expect(ssh.subtitle).toBe("Reconnecting…");
  });

  it("counts the requesting current device on a fresh roster while keeping its route unknown, and clears live claims when stale", () => {
    const now = Date.parse("2026-12-06T01:00:00Z");
    const currentBrowser = makeDevice({ id: "d-cur-browser", label: "Chrome", current: true, last_seen_at: "2026-12-06T00:59:30Z" });
    const currentWatchPhone = makeDevice({ id: "d-cur-watch", label: "iPhone · Safari", current: true, via_relay: true, last_seen_at: "2026-12-06T00:59:30Z" });

    const browserModel = buildOrbitModel({
      machines: [makeMachine({ id: "local", name: "Desk", kind: "local" })],
      devices: [currentBrowser],
      devicesFresh: true,
      relayStatus: onlineRelay,
      watching: false,
      guest: false,
      t,
      now,
    });
    expect(browserModel.center.connectedCount).toBe(1);
    expect(browserModel.center.totalCount).toBe(1);
    expect(browserModel.nodes[0]!.connected).toBe(true);
    expect(browserModel.nodes[0]!.status).toBe("ready");
    expect(browserModel.nodes[0]!.route).toBe("unknown");
    expect(isDirectOrbitRoute(browserModel.nodes[0]!.route)).toBe(false);
    expect(browserModel.nodes[0]!.subtitle).toBe("Connected");

    const watchModel = buildOrbitModel({
      machines: [makeMachine({ id: "local", name: "Desk", kind: "local" })],
      devices: [currentWatchPhone],
      devicesFresh: true,
      relayStatus: onlineRelay,
      watching: true,
      guest: false,
      t,
      now,
    });
    expect(watchModel.center.connectedCount).toBe(1);
    expect(watchModel.nodes[0]!.connected).toBe(true);
    expect(watchModel.nodes[0]!.status).toBe("ready");
    expect(watchModel.nodes[0]!.route).toBe("unknown");
    expect(isDirectOrbitRoute(watchModel.nodes[0]!.route)).toBe(false);
    expect(watchModel.nodes[0]!.subtitle).toBe("Connected");

    // Failed roster refresh: keep the node, drop confirmed live claims until a fresh read succeeds.
    const staleModel = buildOrbitModel({
      machines: [makeMachine({ id: "local", name: "Desk", kind: "local" })],
      devices: [
        makeDevice({
          id: "d-live",
          label: "iPhone · Safari",
          current: true,
          via_relay: true,
          last_seen_at: "2026-12-06T00:59:30Z",
          connection: { route: "lan", rtt_ms: 4, since: "2026-12-06T00:00:00Z" },
        }),
      ],
      devicesFresh: false,
      relayStatus: onlineRelay,
      watching: false,
      guest: false,
      t,
      now,
    });
    expect(staleModel.center.connectedCount).toBe(0);
    expect(staleModel.nodes).toHaveLength(1);
    expect(staleModel.nodes[0]!.connected).toBe(false);
    expect(staleModel.nodes[0]!.offline).toBe(false);
    expect(staleModel.nodes[0]!.status).toBeNull();
    expect(staleModel.nodes[0]!.route).toBe("unknown");
    expect(staleModel.nodes[0]!.rttMs).toBeNull();
    expect(staleModel.nodes[0]!.subtitle).toBe("Last seen just now");
  });

  it("uses action-specific labels for Windows sign-in, bridge updates, and other recovery actions", () => {
    const model = buildOrbitModel({
      machines: [
        makeMachine({ id: "local", name: "Desk", kind: "local" }),
        makeMachine({ id: "win-1", name: "win-box", kind: "ssh", state: "reconnecting", action_required: "windows_login" }),
        makeMachine({ id: "win-2", name: "win-fail", kind: "ssh", state: "disconnected", action_required: "windows_start_failed" }),
        makeMachine({ id: "upd-1", name: "old-bridge", kind: "ssh", state: "disconnected", action_required: "update_bridge" }),
        makeMachine({
          id: "upd-2",
          name: "own-ovis",
          kind: "ssh",
          state: "disconnected",
          action_required: "update_bridge",
          remote_ovis: { version: "0.1.0", latest_version: "0.2.0", updatable: true } as unknown as Machine["remote_ovis"],
        }),
        makeMachine({ id: "conf-1", name: "conflict", kind: "ssh", state: "disconnected", action_required: "bridge_conflict" }),
        makeMachine({ id: "choose-1", name: "picker", kind: "ssh", state: "disconnected", action_required: "choose_herdr" }),
        makeMachine({ id: "saved-1", name: "saved-pc", kind: "ssh", state: "disconnected", action_required: "connect" }),
        makeMachine({ id: "setup-1", name: "needs-setup", kind: "ssh", state: "disconnected", action_required: "setup" }),
      ],
      devices: [],
      relayStatus: onlineRelay,
      watching: false,
      guest: false,
      t,
    });

    expect(model.center.connectedCount).toBe(0);
    const byId = (id: string) => model.nodes.find((n) => n.targetId === id)!;

    expect(byId("win-1").status).toBe("needs-you");
    expect(byId("win-1").subtitle).toBe("Waiting for Windows sign-in");
    expect(byId("win-2").subtitle).toBe("Windows desktop startup failed");
    expect(byId("upd-1").subtitle).toBe("Bridge update needed");
    expect(byId("upd-2").subtitle).toBe("Update this PC's Ovis");
    expect(byId("conf-1").subtitle).toBe("Bridge connection conflict");
    expect(byId("choose-1").subtitle).toBe("Choose what to connect to");
    expect(byId("saved-1").status).toBe("offline");
    expect(byId("saved-1").subtitle).toBe("Saved in herdr");
    expect(byId("setup-1").status).toBe("needs-you");
    expect(byId("setup-1").subtitle).toBe("Setup needed");
  });

  it("distinguishes direct, hc, connecting, setup-needed, and errored remote PCs", () => {
    const model = buildOrbitModel({
      machines: [
        makeMachine({ id: "local", name: "Desk", kind: "local" }),
        makeMachine({ id: "legacy-direct", name: "legacy", kind: "relay", route: "direct", state: "connected" }),
        makeMachine({ id: "hc-1", name: "core-box", kind: "hc", state: "connected" }),
        makeMachine({ id: "connecting-1", name: "starting", kind: "ssh", state: "connecting" }),
        makeMachine({ id: "setup-1", name: "needs-setup", kind: "ssh", state: "disconnected", action_required: "setup" }),
        makeMachine({ id: "err-1", name: "broken", kind: "ssh", state: "error" }),
      ],
      devices: [
        makeDevice({ id: "acct", label: "iPhone · Safari", through_account: true, via_relay: true, last_seen_at: "2026-12-01T15:45:00Z" }),
      ],
      relayStatus: onlineRelay,
      watching: false,
      guest: true,
      t,
      now: Date.parse("2026-12-06T01:00:00Z"),
    });

    expect(model.center.connectedCount).toBe(2);
    expect(model.center.totalCount).toBe(6);

    const legacy = model.nodes.find((n) => n.targetId === "legacy-direct")!;
    expect(legacy.route).toBe("direct");
    expect(isDirectOrbitRoute(legacy.route)).toBe(true);
    expect(legacy.routeLabel).toBe("Direct");

    const hc = model.nodes.find((n) => n.targetId === "hc-1")!;
    expect(hc.connected).toBe(true);
    expect(hc.route).toBe("hc");
    expect(isDirectOrbitRoute(hc.route)).toBe(false);

    const connecting = model.nodes.find((n) => n.targetId === "connecting-1")!;
    expect(connecting.connected).toBe(false);
    expect(connecting.status).toBe("checking");
    expect(connecting.subtitle).toBe("Connecting…");

    const setup = model.nodes.find((n) => n.targetId === "setup-1")!;
    expect(setup.connected).toBe(false);
    expect(setup.status).toBe("needs-you");
    expect(setup.subtitle).toBe("Setup needed");

    const broken = model.nodes.find((n) => n.targetId === "err-1")!;
    expect(broken.connected).toBe(false);
    expect(broken.offline).toBe(true);
    expect(broken.status).toBe("failed");
    expect(broken.subtitle).toBe("Connection error");

    const acct = model.nodes.find((n) => n.targetId === "acct")!;
    expect(acct.connected).toBe(false);
    expect(acct.offline).toBe(false);
    expect(acct.status).toBeNull();
    expect(acct.subtitle).toMatch(/^Last seen /);
  });
});

describe("layoutOrbit", () => {
  it("folds excess nodes into an aggregate node in compact mode while keeping busy nodes visible", () => {
    const machines = Array.from({ length: 9 }, (_, index) =>
      makeMachine({
        id: `pc-${index}`,
        name: `pc-${index}`,
        kind: "ssh",
        state: index === 8 ? "connected" : "disconnected",
        snapshot: index === 8
          ? ({ workspaces: [], panes: [makePane("Claude", "blocked")] } as unknown as Machine["snapshot"])
          : null,
      }),
    );
    const model = buildOrbitModel({
      machines: [makeMachine({ id: "local", name: "Host", kind: "local" }), ...machines],
      devices: [],
      relayStatus: onlineRelay,
      watching: false,
      guest: false,
      t,
    });
    const layout = layoutOrbit(model.nodes, 360, 340, { compact: true, showAgents: true });
    expect(layout.nodes).toHaveLength(COMPACT_NODE_LIMIT);
    expect(layout.nodes.some((placed) => placed.node?.targetId === "pc-8")).toBe(true);
    const aggregate = layout.nodes.find((placed) => placed.node === null)!;
    expect(aggregate.foldedCount).toBe(9 - (COMPACT_NODE_LIMIT - 1));
    const busyNode = layout.nodes.find((placed) => placed.node?.targetId === "pc-8")!;
    expect(busyNode.agents).toHaveLength(1);
  });

  it("omits outer agent nodes when showAgents is false", () => {
    const model = buildOrbitModel({
      machines: [
        makeMachine({ id: "local", name: "Host", kind: "local" }),
        makeMachine({
          id: "gpu",
          name: "gpu",
          kind: "ssh",
          snapshot: { workspaces: [], panes: [makePane("Claude", "working")] } as unknown as Machine["snapshot"],
        }),
      ],
      devices: [],
      relayStatus: onlineRelay,
      watching: false,
      guest: false,
      t,
    });
    const calm = layoutOrbit(model.nodes, 680, 326, { compact: false, showAgents: false });
    expect(calm.nodes[0]!.agents).toHaveLength(0);
    const full = layoutOrbit(model.nodes, 680, 390, { compact: false, showAgents: true });
    expect(full.nodes[0]!.agents).toHaveLength(1);
  });
});

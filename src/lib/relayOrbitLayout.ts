/**
 * Radial orbit layout and spring physics for the PCs & devices connection map.
 * Orbit geometry and rubber-band/spring motion adapted from GOAT's FleetGraph
 * (https://github.com/goat-si/goat, MIT license), tailored to Ovis's hub-and-spoke
 * model (this PC at the center, paired devices & remote PCs on the inner orbit,
 * and optional active agents on the outer orbit).
 */
import type { DeviceRoute, PairedDevice } from "../../shared/access.ts";
import type { Machine } from "../../shared/machines.ts";
import type { HerdrPane, RelayStatus } from "../../shared/protocol.ts";
import { GLOBAL_RELAY, SEOUL_RELAY } from "../../shared/relay-regions.ts";
import type { StatusDotState } from "../components/StatusDot.tsx";
import { fallbackInitial } from "./agentMark.ts";
import { currentLocale, type Translate } from "./i18n.ts";
import { lastSeen } from "./lastSeen.ts";
import { pcWay } from "./pcWay.ts";
import { labelDevice } from "./phone.ts";
import { otherPcServer } from "./relay/otherPcs.ts";
import { paneStatus } from "./status.ts";

export const MAX_ORBIT_NODES = 40;
export const SINGLE_RING_LIMIT = 12;
export const COMPACT_WIDTH = 460;
export const COMPACT_NODE_LIMIT = 6;
export const MAX_AGENTS_PER_NODE = 4;
export const PULL_REACH = 88;
export const AGENT_FOLLOW = 0.7;

const STIFFNESS = 180;
const DAMPING = 11;
/** Matches DevicesPanel's recent-activity cutoff so a cookie browser isn't marked offline. */
const SEEN_LATELY_MS = 2 * 60_000;

export interface OrbitPoint {
  readonly x: number;
  readonly y: number;
}

export const ZERO_VECTOR: OrbitPoint = { x: 0, y: 0 };

export interface OrbitSpring {
  readonly offset: OrbitPoint;
  readonly velocity: OrbitPoint;
}

/** Eases a raw pointer pull so a node approaches `reach` without ever exceeding it. */
export function rubberBand(pull: OrbitPoint, reach = PULL_REACH): OrbitPoint {
  const distance = Math.hypot(pull.x, pull.y);
  if (distance === 0) return ZERO_VECTOR;
  const eased = reach * (1 - Math.exp(-distance / reach));
  return { x: (pull.x / distance) * eased, y: (pull.y / distance) * eased };
}

/** Advances a damped spring toward rest; returns null once settled. */
export function stepSpring(spring: OrbitSpring, seconds: number): OrbitSpring | null {
  const dt = Math.min(Math.max(seconds, 0), 1 / 30);
  const vx = spring.velocity.x + (-STIFFNESS * spring.offset.x - DAMPING * spring.velocity.x) * dt;
  const vy = spring.velocity.y + (-STIFFNESS * spring.offset.y - DAMPING * spring.velocity.y) * dt;
  const x = spring.offset.x + vx * dt;
  const y = spring.offset.y + vy * dt;
  if (Math.hypot(x, y) < 0.3 && Math.hypot(vx, vy) < 4) return null;
  return { offset: { x, y }, velocity: { x: vx, y: vy } };
}

export type OrbitNodeKind = "pc" | "phone" | "tablet" | "browser";
export type OrbitRouteKind = "relay" | "lan" | "tailscale" | "ssh" | "address" | "direct" | "hc" | "offline" | "unknown";

/** True only when the connection is confirmed over a direct non-relay transport. */
export function isDirectOrbitRoute(route: OrbitRouteKind): boolean {
  return route === "lan" || route === "tailscale" || route === "ssh" || route === "address" || route === "direct";
}

export interface OrbitAgent {
  readonly key: string;
  readonly label: string;
  readonly initial: string;
  readonly state: "working" | "blocked" | "idle";
  readonly count: number;
}

export interface OrbitNode {
  readonly id: string;
  readonly kind: OrbitNodeKind;
  readonly label: string;
  readonly route: OrbitRouteKind;
  readonly relay?: string;
  readonly rttMs: number | null;
  /** Null when live presence cannot be verified (cookie browser, Watch/Portal caller, or recently seen without an active session). */
  readonly status: StatusDotState | null;
  readonly subtitle: string;
  readonly routeLabel: string;
  readonly agents: readonly OrbitAgent[];
  readonly working: number;
  readonly blocked: number;
  readonly current?: boolean;
  /** True only when live connectivity is confirmed (active device connection or connected remote PC). */
  readonly connected: boolean;
  /** True only when confirmed offline/disconnected/errored (never true for unverified watch/portal/cookie devices). */
  readonly offline: boolean;
  /** Selector attribute value to highlight the matching row in PCs & devices. */
  readonly targetKind: "machine" | "device";
  readonly targetId: string;
}

export interface OrbitCenter {
  readonly label: string;
  readonly relayPhase: RelayStatus["phase"] | null;
  readonly relayUrl: string | null;
  readonly relayLabel: string | null;
  readonly connectedCount: number;
  readonly totalCount: number;
  readonly working: number;
  readonly blocked: number;
}

export interface OrbitModel {
  readonly center: OrbitCenter;
  readonly nodes: readonly OrbitNode[];
}

export interface PlacedAgent extends OrbitPoint {
  readonly key: string;
  readonly agent: OrbitAgent | null;
  readonly foldedCount: number;
  readonly labelBelow: boolean;
}

export interface PlacedOrbitNode extends OrbitPoint {
  readonly key: string;
  readonly node: OrbitNode | null;
  readonly foldedCount: number;
  readonly angle: number;
  readonly edge: string;
  readonly agents: readonly PlacedAgent[];
}

export interface OrbitLayout {
  readonly width: number;
  readonly height: number;
  readonly center: OrbitPoint;
  readonly inner: { readonly rx: number; readonly ry: number };
  readonly outer: { readonly rx: number; readonly ry: number };
  readonly compact: boolean;
  readonly labelChars: number;
  readonly nodes: readonly PlacedOrbitNode[];
}

const round = (value: number): number => Math.round(value * 10) / 10;

export function orbitEdge(center: OrbitPoint, point: OrbitPoint): string {
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  const length = Math.hypot(dx, dy) || 1;
  const bend = 0.16 * length;
  const cx = round((center.x + point.x) / 2 - (dy / length) * bend);
  const cy = round((center.y + point.y) / 2 + (dx / length) * bend);
  return `M${round(center.x)} ${round(center.y)} Q${cx} ${cy} ${round(point.x)} ${round(point.y)}`;
}

function relayPlaceLabel(relay: string | undefined, t: Translate): string {
  if (relay === SEOUL_RELAY) return t("Seoul relay");
  if (relay === GLOBAL_RELAY || relay === undefined) return t("Through the relay");
  try {
    return new URL(relay).host;
  } catch {
    return t("Through the relay");
  }
}

function deviceKindOf(label: string): OrbitNodeKind {
  const kind = labelDevice(label);
  if (kind === "iPhone" || kind === "Android") return "phone";
  if (kind === "iPad") return "tablet";
  return "browser";
}

function machineDotState(machine: Machine): StatusDotState {
  if (machine.state === "connected") return "ready";
  if (machine.action_required != null && machine.action_required !== "connect") return "needs-you";
  if (machine.state === "connecting" || machine.state === "reconnecting") return "checking";
  if (machine.state === "error") return "failed";
  return "offline";
}

function machineActionLabel(machine: Machine, t: Translate): string | null {
  switch (machine.action_required) {
    case "windows_login":
      return t("Waiting for Windows sign-in");
    case "windows_start_failed":
      return t("Windows desktop startup failed");
    case "update_bridge":
      return machine.remote_ovis ? t("Update this PC's Ovis") : t("Bridge update needed");
    case "bridge_conflict":
      return t("Bridge connection conflict");
    case "choose_herdr":
      return t("Choose what to connect to");
    case "connect":
      return t("Saved in herdr");
    case "install_ovis":
      return t("Install Ovis there");
    case "setup":
      return t("Setup needed");
    case null:
    case undefined:
      return null;
  }
}

function extractAgents(panes: readonly HerdrPane[] | undefined): { agents: OrbitAgent[]; working: number; blocked: number } {
  if (!panes || panes.length === 0) return { agents: [], working: 0, blocked: 0 };
  const grouped = new Map<string, { label: string; state: "working" | "blocked" | "idle"; count: number }>();
  let working = 0;
  let blocked = 0;
  for (const pane of panes) {
    const raw = (pane.display_agent ?? pane.agent ?? "").trim();
    if (!raw) continue;
    const status = paneStatus(pane);
    const rank = status === "blocked" ? "blocked" : status === "working" || status === "waiting" ? "working" : "idle";
    if (rank === "blocked") blocked += 1;
    else if (rank === "working") working += 1;
    const key = raw.toLowerCase();
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, { label: raw, state: rank, count: 1 });
    } else {
      existing.count += 1;
      if (rank === "blocked" || (rank === "working" && existing.state === "idle")) existing.state = rank;
    }
  }
  const priority = { blocked: 0, working: 1, idle: 2 } as const;
  const agents = [...grouped.entries()]
    .sort((a, b) => priority[a[1].state] - priority[b[1].state] || b[1].count - a[1].count)
    .map(([key, item]): OrbitAgent => ({
      key,
      label: item.label,
      initial: fallbackInitial(item.label),
      state: item.state,
      count: item.count,
    }));
  return { agents, working, blocked };
}

function seenWhen(device: PairedDevice, now: number): string {
  // Matches DevicesPanel: an account-admitted device is shown by its UTC day, never time of day.
  if (device.through_account && device.last_seen_at !== null) {
    return new Date(device.last_seen_at).toLocaleDateString(currentLocale(), { timeZone: "UTC" });
  }
  return lastSeen(device.last_seen_at, now);
}

function deviceRouteLabel(route: DeviceRoute, relay: string | undefined, t: Translate): string {
  if (route === "lan") return t("Same Wi-Fi, direct");
  if (route === "tailscale") return t("Tailscale, direct");
  return relayPlaceLabel(relay, t);
}

function machineRouteLabel(route: OrbitRouteKind, relay: string | undefined, t: Translate): string {
  if (route === "relay") return relayPlaceLabel(relay, t);
  if (route === "tailscale") return t("Tailscale, direct");
  if (route === "lan") return t("Same Wi-Fi, direct");
  if (route === "ssh") return "SSH";
  if (route === "address") return t("Address");
  if (route === "direct") return t("Direct");
  return t("Connected");
}

function nodePriority(node: OrbitNode): number {
  if (node.blocked > 0) return 0;
  if (node.working > 0) return 1;
  if (node.connected) return 2;
  if (!node.offline) return 3;
  return 4;
}

export function buildOrbitModel({
  machines,
  devices,
  devicesFresh = true,
  relayStatus,
  watching,
  guest,
  t,
  now = Date.now(),
}: {
  readonly machines: readonly Machine[];
  readonly devices: readonly PairedDevice[];
  /** False when the latest device roster refresh failed so cached live connections are not shown as confirmed. */
  readonly devicesFresh?: boolean;
  readonly relayStatus: RelayStatus | null;
  readonly watching: boolean;
  readonly guest: boolean;
  readonly t: Translate;
  readonly now?: number;
}): OrbitModel {
  const local = machines.find((machine) => machine.kind === "local");
  const remotes = machines.filter((machine) => machine.kind !== "local" && otherPcServer(machine.id) === null);
  const localAgents = extractAgents(local?.snapshot?.panes);
  const nodes: OrbitNode[] = [];

  for (const device of devices) {
    const conn = devicesFresh ? device.connection : undefined;
    const confirmed = conn !== undefined;
    const currentPresent = devicesFresh && device.current === true;
    const connected = confirmed || currentPresent;
    const seenLately = !device.through_account && device.last_seen_at !== null && now - Date.parse(device.last_seen_at) < SEEN_LATELY_MS;
    const offline = devicesFresh && !connected && device.via_relay === true && !watching && !guest && !seenLately;
    const route: OrbitRouteKind = confirmed ? conn.route : offline ? "offline" : "unknown";
    const when = connected ? "" : seenWhen(device, now);
    const routeText = confirmed
      ? deviceRouteLabel(conn.route, conn.relay, t)
      : currentPresent
        ? t("Connected")
        : offline
          ? t("Offline · last seen {when}", { when })
          : t("Last seen {when}", { when });
    const subtitle = confirmed
      ? (conn.rtt_ms !== null ? `${routeText} · ${t("{n} ms", { n: conn.rtt_ms })}` : routeText)
      : currentPresent
        ? routeText
        : offline
          ? t("Offline")
          : routeText;
    nodes.push({
      id: `device:${device.id}`,
      kind: deviceKindOf(device.label),
      label: device.label,
      route,
      ...(conn?.relay !== undefined ? { relay: conn.relay } : {}),
      rttMs: conn?.rtt_ms ?? null,
      status: connected ? "ready" : offline ? "offline" : null,
      subtitle,
      routeLabel: routeText,
      agents: [],
      working: 0,
      blocked: 0,
      ...(device.current ? { current: true } : {}),
      connected,
      offline,
      targetKind: "device",
      targetId: device.id,
    });
  }

  for (const machine of remotes) {
    const way = pcWay(machine);
    const connected = machine.state === "connected";
    const status = machineDotState(machine);
    const offline = !connected && status !== "checking" && status !== "needs-you";
    const route: OrbitRouteKind = !connected
      ? (status === "checking" ? "unknown" : "offline")
      : way !== null
        ? way
        : machine.kind === "relay" && machine.route === "direct"
          ? "direct"
          : machine.kind === "hc"
            ? "hc"
            : "unknown";
    const actionLabel = !connected && !(machine.action_required === "connect" && status === "checking")
      ? machineActionLabel(machine, t)
      : null;
    const routeText = connected
      ? machineRouteLabel(route, machine.relay?.relay, t)
      : actionLabel !== null
        ? actionLabel
        : machine.state === "connecting"
          ? t("Connecting…")
          : machine.state === "reconnecting"
            ? t("Reconnecting…")
            : machine.state === "error"
              ? t("Connection error")
              : t("Offline");
    const { agents, working, blocked } = connected ? extractAgents(machine.snapshot?.panes) : { agents: [], working: 0, blocked: 0 };
    nodes.push({
      id: `machine:${machine.id}`,
      kind: "pc",
      label: machine.name,
      route,
      ...(machine.relay?.relay !== undefined ? { relay: machine.relay.relay } : {}),
      rttMs: null,
      status,
      subtitle: routeText,
      routeLabel: routeText,
      agents,
      working,
      blocked,
      connected,
      offline,
      targetKind: "machine",
      targetId: machine.id,
    });
  }

  const connectedCount = nodes.filter((node) => node.connected).length;
  const working = localAgents.working + nodes.reduce((sum, node) => sum + node.working, 0);
  const blocked = localAgents.blocked + nodes.reduce((sum, node) => sum + node.blocked, 0);
  const relayLabel = relayStatus && relayStatus.phase !== "off"
    ? relayPlaceLabel(relayStatus.relay, t)
    : null;

  return {
    center: {
      label: local?.name ?? t("This PC"),
      relayPhase: relayStatus?.phase ?? null,
      relayUrl: relayStatus?.relay ?? null,
      relayLabel,
      connectedCount,
      totalCount: nodes.length,
      working,
      blocked,
    },
    nodes,
  };
}

export function orbitSize(nodeCount: number, containerWidth: number, showAgents: boolean, fillHeight: boolean, containerHeight = 0): { width: number; height: number; compact: boolean } {
  const safeWidth = Math.max(300, Math.round(containerWidth));
  const compact = safeWidth < COMPACT_WIDTH;
  if (compact) {
    const height = Math.min(400, Math.max(296, Math.round(safeWidth * 0.94)));
    return { width: safeWidth, height: fillHeight && containerHeight > 0 ? Math.max(height, containerHeight) : height, compact: true };
  }
  const width = Math.min(960, Math.max(540, safeWidth));
  const baseHeight = showAgents ? 390 : nodeCount > SINGLE_RING_LIMIT ? 410 : 326;
  const height = fillHeight && containerHeight > 0 ? Math.max(baseHeight, Math.round(containerHeight)) : baseHeight;
  return { width, height, compact: false };
}

function nodeAngles(count: number, compact: boolean): number[] {
  if (count === 0) return [];
  if (count === 1) return [0];
  if (count === 2) return compact ? [-Math.PI / 2, Math.PI / 2] : [Math.PI, 0];
  return Array.from({ length: count }, (_, index) => -Math.PI / 2 + ((index + (compact ? 0.25 : 0.5)) * 2 * Math.PI) / count);
}

export function layoutOrbit(
  nodes: readonly OrbitNode[],
  width: number,
  height: number,
  options: { readonly compact: boolean; readonly showAgents: boolean },
): OrbitLayout {
  const { compact, showAgents } = options;
  const limit = compact ? COMPACT_NODE_LIMIT : MAX_ORBIT_NODES;
  let shown: readonly OrbitNode[];
  let foldedCount = 0;
  if (nodes.length > limit) {
    const ranked = [...nodes].sort((a, b) => nodePriority(a) - nodePriority(b));
    shown = ranked.slice(0, limit - 1);
    foldedCount = ranked.length - shown.length;
  } else {
    shown = nodes;
  }

  const center: OrbitPoint = { x: round(width / 2), y: round(height / 2) };
  const outer = {
    rx: Math.max(80, round(width / 2 - (compact ? 38 : 66))),
    ry: Math.max(72, round(height / 2 - (compact ? 36 : 44))),
  };
  const staggered = !compact && shown.length + (foldedCount > 0 ? 1 : 0) > SINGLE_RING_LIMIT;
  const inner = {
    rx: compact ? round(width * 0.3) : showAgents ? round(Math.min(width * 0.26, outer.rx - 72)) : round(width * (staggered ? 0.27 : 0.31)),
    ry: compact ? round(height * 0.28) : showAgents ? round(Math.min(height * 0.25, outer.ry - 58)) : round(height * (staggered ? 0.27 : 0.3)),
  };

  const slots: readonly (OrbitNode | null)[] = foldedCount > 0 ? [...shown, null] : shown;
  const angles = nodeAngles(slots.length, compact);
  const slotStep = slots.length > 0 ? (2 * Math.PI) / slots.length : Math.PI;
  const labelChars = compact ? 13 : staggered ? 14 : 18;

  const placed: PlacedOrbitNode[] = slots.map((node, index) => {
    const angle = angles[index] ?? 0;
    const band = staggered && index % 2 === 1 ? 1.24 : 1;
    const x = round(center.x + inner.rx * band * Math.cos(angle));
    const y = round(center.y + inner.ry * band * Math.sin(angle));
    const edge = orbitEdge(center, { x, y });
    if (node === null) {
      return { key: "__more", node: null, foldedCount, angle, x, y, edge, agents: [] };
    }

    const agents: PlacedAgent[] = [];
    if (showAgents && node.agents.length > 0) {
      const agentLimit = compact ? 2 : MAX_AGENTS_PER_NODE;
      const shownAgents = node.agents.length > agentLimit ? node.agents.slice(0, agentLimit - 1) : node.agents;
      const foldedAgents = node.agents.length > agentLimit ? node.agents.length - shownAgents.length : 0;
      const agentSlots: readonly (OrbitAgent | null)[] = foldedAgents > 0 ? [...shownAgents, null] : shownAgents;
      const spread = Math.min(0.36, slotStep / (agentSlots.length + 0.6));
      agentSlots.forEach((agent, agentIndex) => {
        const agentAngle = angle + (agentIndex - (agentSlots.length - 1) / 2) * spread;
        const ax = round(center.x + outer.rx * Math.cos(agentAngle));
        const ay = round(center.y + outer.ry * Math.sin(agentAngle));
        agents.push({
          key: agent ? `${node.id}:agent:${agent.key}` : `${node.id}:agent:more`,
          agent,
          foldedCount: agent ? 0 : foldedAgents,
          x: ax,
          y: ay,
          labelBelow: ay >= center.y - 4,
        });
      });
    }

    return { key: node.id, node, foldedCount: 0, angle, x, y, edge, agents };
  });

  return { width, height, center, inner, outer, compact, labelChars, nodes: placed };
}

export function truncateOrbitLabel(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

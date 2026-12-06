import { useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Globe, Laptop, Maximize2, Minimize2, Smartphone, Tablet } from "lucide-react";

import "./RelayOrbitMap.css";

import type { PairedDevice } from "../../shared/access.ts";
import type { Machine } from "../../shared/machines.ts";
import type { RelayStatus } from "../../shared/protocol.ts";
import { useT } from "../lib/i18n.ts";
import {
  AGENT_FOLLOW,
  buildOrbitModel,
  isDirectOrbitRoute,
  layoutOrbit,
  orbitEdge,
  orbitSize,
  PULL_REACH,
  rubberBand,
  stepSpring,
  truncateOrbitLabel,
  ZERO_VECTOR,
  type OrbitModel,
  type OrbitNode,
  type OrbitNodeKind,
  type OrbitPoint,
  type OrbitSpring,
  type PlacedOrbitNode,
} from "../lib/relayOrbitLayout.ts";
import { usePhoneSheetBack } from "../lib/sheetHistory.ts";
import { nativeModalOver, useFocusTrap } from "../lib/useFocusTrap.ts";
import { useMediaQuery } from "../lib/useMediaQuery.ts";
import { usePageVisible } from "../lib/visibility.ts";
import { SLOW_MS } from "./ConnectionLine.tsx";
import { matchesSettingsQuery, SettingsGroup, SettingsQuery } from "./SettingsControls.tsx";
import { StatusDot, type StatusDotState } from "./StatusDot.tsx";

const CLICK_SLOP = 4;
const MAX_PARTICLES = 16;
const PARTICLE_SECONDS = 2.6;
const DEFAULT_WIDTH = 680;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return target.closest("[contenteditable='true'], [contenteditable='']") !== null;
}

function addOffset(point: OrbitPoint, offset: OrbitPoint | undefined, share = 1): OrbitPoint {
  return offset === undefined ? point : { x: point.x + offset.x * share, y: point.y + offset.y * share };
}

function NodeGlyph({ kind, size = 14 }: { readonly kind: OrbitNodeKind; readonly size?: number }) {
  const half = -size / 2;
  switch (kind) {
    case "phone":
      return <Smartphone x={half} y={half} width={size} height={size} aria-hidden="true" />;
    case "tablet":
      return <Tablet x={half} y={half} width={size} height={size} aria-hidden="true" />;
    case "browser":
      return <Globe x={half} y={half} width={size} height={size} aria-hidden="true" />;
    default:
      return <Laptop x={half} y={half} width={size} height={size} aria-hidden="true" />;
  }
}

function OrbitStatusGlyph({ state, x, y }: { readonly state: StatusDotState; readonly x: number; readonly y: number }) {
  return (
    <g className="relay-orbit-status" data-state={state} transform={`translate(${x} ${y})`} aria-hidden="true">
      <circle r={6} className="relay-orbit-status-halo" />
      {state === "checking" ? (
        <path d="M0 -3.5a3.5 3.5 0 1 1 -3.5 3.5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
      ) : (
        <circle r={3.5} fill={state === "ready" ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.5} />
      )}
      {state === "needs-you" && <path d="M0 -3.5a3.5 3.5 0 0 0 0 7z" fill="currentColor" />}
      {state === "failed" && <path d="M-1.8 -1.8L1.8 1.8M1.8 -1.8L-1.8 1.8" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" />}
    </g>
  );
}

function useContainerBox(trackHeight: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: DEFAULT_WIDTH, height: 0 });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      const width = rect.width > 0 ? Math.floor(rect.width) : DEFAULT_WIDTH;
      const height = trackHeight && rect.height > 0 ? Math.floor(rect.height) : 0;
      setBox((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [trackHeight]);
  return [ref, box] as const;
}

function usePullableNodes(svgRef: RefObject<SVGSVGElement | null>, viewWidth: number, reduced: boolean) {
  const [offsets, setOffsets] = useState<ReadonlyMap<string, OrbitPoint>>(() => new Map());
  const offsetsRef = useRef(offsets);
  offsetsRef.current = offsets;
  const held = useRef<{
    key: string;
    pointerId: number;
    startX: number;
    startY: number;
    base: OrbitPoint;
    moved: boolean;
  } | null>(null);
  const springs = useRef(new Map<string, OrbitSpring>());
  const frame = useRef<number | null>(null);
  const lastTick = useRef(0);
  const suppressClick = useRef<string | null>(null);
  const suppressTimer = useRef<number | null>(null);

  const clearSuppressedClick = useCallback(() => {
    suppressClick.current = null;
    if (suppressTimer.current !== null) {
      window.clearTimeout(suppressTimer.current);
      suppressTimer.current = null;
    }
  }, []);

  const tick = useCallback((now: number) => {
    const seconds = lastTick.current === 0 ? 1 / 60 : (now - lastTick.current) / 1000;
    lastTick.current = now;
    const settled = new Map<string, OrbitPoint>();
    for (const [key, spring] of springs.current) {
      const next = stepSpring(spring, seconds);
      if (next === null) springs.current.delete(key);
      else {
        springs.current.set(key, next);
        settled.set(key, next.offset);
      }
    }
    setOffsets((current) => {
      const merged = new Map<string, OrbitPoint>();
      for (const [key, value] of current) {
        if (key === held.current?.key) merged.set(key, value);
      }
      for (const [key, value] of settled) merged.set(key, value);
      offsetsRef.current = merged;
      return merged;
    });
    if (springs.current.size > 0) {
      frame.current = window.requestAnimationFrame(tick);
    } else {
      frame.current = null;
      lastTick.current = 0;
    }
  }, []);

  useEffect(() => () => {
    if (frame.current !== null) window.cancelAnimationFrame(frame.current);
    clearSuppressedClick();
  }, [clearSuppressedClick]);

  const press = (key: string, event: ReactPointerEvent<SVGGElement>) => {
    if (event.button !== 0 || held.current !== null) return;
    clearSuppressedClick();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    springs.current.delete(key);
    held.current = {
      key,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      base: offsetsRef.current.get(key) ?? ZERO_VECTOR,
      moved: false,
    };
  };

  const move = (event: ReactPointerEvent<SVGGElement>) => {
    const current = held.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const rect = svgRef.current?.getBoundingClientRect();
    const scale = rect && rect.width > 0 ? viewWidth / rect.width : 1;
    const dx = (event.clientX - current.startX) * scale;
    const dy = (event.clientY - current.startY) * scale;
    if (!current.moved && Math.hypot(dx, dy) < CLICK_SLOP) return;
    current.moved = true;
    const pulled = rubberBand({ x: current.base.x + dx, y: current.base.y + dy }, PULL_REACH);
    const next = new Map(offsetsRef.current).set(current.key, pulled);
    offsetsRef.current = next;
    setOffsets(next);
  };

  const release = (event: ReactPointerEvent<SVGGElement>, canceled = false): void => {
    const current = held.current;
    if (!current || current.pointerId !== event.pointerId) return;
    held.current = null;
    const offset = offsetsRef.current.get(current.key) ?? ZERO_VECTOR;
    const displaced = Math.hypot(offset.x, offset.y) > 0;
    if (!current.moved && !displaced) return;
    if (current.moved && !canceled) {
      // Suppress the synthetic click that follows pointerup after a drag, without leaking to later clicks.
      clearSuppressedClick();
      const draggedKey = current.key;
      suppressClick.current = draggedKey;
      suppressTimer.current = window.setTimeout(() => {
        if (suppressClick.current === draggedKey) suppressClick.current = null;
        suppressTimer.current = null;
      }, 0);
    }
    if (reduced) {
      const next = new Map(offsetsRef.current);
      next.delete(current.key);
      offsetsRef.current = next;
      setOffsets(next);
      return;
    }
    springs.current.set(current.key, { offset, velocity: ZERO_VECTOR });
    if (frame.current === null) frame.current = window.requestAnimationFrame(tick);
  };

  const consumeDragClick = (key: string): boolean => {
    if (suppressClick.current !== key) return false;
    clearSuppressedClick();
    return true;
  };

  return { offsets, press, move, release, consumeDragClick };
}

function edgeToneClass(node: OrbitNode | null): string {
  if (node === null || node.offline) return "is-offline";
  if (node.status === "checking") return "is-checking";
  if (node.status === "needs-you" || node.status === "failed") return "is-offline";
  if (!node.connected) return "is-unknown";
  if (node.route === "relay") return node.rttMs !== null && node.rttMs > SLOW_MS ? "is-slow" : "is-relay";
  if (isDirectOrbitRoute(node.route)) return "is-direct";
  return "is-unknown";
}

function ringToneClass(node: OrbitNode, selected: boolean): string {
  if (selected) return "is-selected";
  if (node.offline) return "is-offline";
  if (node.status === "needs-you" || node.status === "failed" || node.blocked > 0 || (node.rttMs !== null && node.rttMs > SLOW_MS)) return "is-attention";
  if (node.status === "checking") return "is-checking";
  if (!node.connected) return "is-unknown";
  if (node.route === "relay") return "is-relay";
  if (isDirectOrbitRoute(node.route)) return "is-direct";
  return "is-unknown";
}

interface OrbitCanvasProps {
  readonly model: OrbitModel;
  readonly showAgents: boolean;
  readonly selectedId: string | null;
  readonly onSelect: (node: OrbitNode | null) => void;
  readonly fillHeight?: boolean;
}

function OrbitCanvas({ model, showAgents, selectedId, onSelect, fillHeight = false }: OrbitCanvasProps) {
  const t = useT();
  const [stageRef, box] = useContainerBox(fillHeight);
  const svgRef = useRef<SVGSVGElement>(null);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const visible = usePageVisible();
  const animated = showAgents && !reduced && visible;

  const sized = useMemo(
    () => orbitSize(model.nodes.length, box.width, showAgents, fillHeight, box.height),
    [model.nodes.length, box.width, showAgents, fillHeight, box.height],
  );
  const layout = useMemo(
    () => layoutOrbit(model.nodes, sized.width, sized.height, { compact: sized.compact, showAgents }),
    [model.nodes, sized.width, sized.height, sized.compact, showAgents],
  );
  const { offsets, press, move, release, consumeDragClick } = usePullableNodes(svgRef, layout.width, reduced);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    if (visible) svg.unpauseAnimations?.();
    else svg.pauseAnimations?.();
  }, [visible]);

  const placed = useMemo(() => layout.nodes.map((entry: PlacedOrbitNode) => {
    const offset = offsets.get(entry.key);
    const at = addOffset(entry, offset);
    return {
      entry,
      at,
      edge: offset === undefined ? entry.edge : orbitEdge(layout.center, at),
      agents: entry.agents.map((agent) => ({
        agent,
        at: addOffset(agent, offset, AGENT_FOLLOW),
      })),
    };
  }), [layout.nodes, layout.center, offsets]);

  const particles = useMemo(() => {
    if (!animated) return [];
    const list: { key: string; path: string; index: number }[] = [];
    for (const item of placed) {
      if (!item.entry.node || !item.entry.node.connected) continue;
      for (const { agent, at } of item.agents) {
        if (agent.agent?.state !== "working") continue;
        list.push({ key: agent.key, path: `${item.edge} L ${at.x} ${at.y}`, index: list.length });
        if (list.length >= MAX_PARTICLES) return list;
      }
    }
    return list;
  }, [animated, placed]);

  const nodeRadius = layout.compact ? 16 : 18;
  const statusOffset = Math.round(nodeRadius * 0.72);
  const relayOff = model.center.relayPhase === "off";
  const centerSub = relayOff
    ? t("Relay off")
    : model.center.relayLabel !== null
      ? model.center.relayLabel
      : t("{connected} of {total} connected", { connected: model.center.connectedCount, total: model.center.totalCount });

  return (
    <div ref={stageRef} className="relay-orbit-stage">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        className={`relay-orbit-svg${fillHeight ? " is-fill" : ""}`}
        data-paused={visible ? undefined : ""}
        role="group"
        aria-label={t("Connection map")}
      >
        <ellipse
          cx={layout.center.x}
          cy={layout.center.y}
          rx={layout.inner.rx}
          ry={layout.inner.ry}
          className={`relay-orbit-ring${animated ? " is-animated" : ""}`}
        />
        {showAgents && (
          <ellipse
            cx={layout.center.x}
            cy={layout.center.y}
            rx={layout.outer.rx}
            ry={layout.outer.ry}
            className="relay-orbit-ring is-outer"
          />
        )}

        {placed.map(({ entry, edge, at, agents }) => {
          const selected = entry.node !== null && selectedId === entry.node.id;
          const dim = selectedId !== null && !selected;
          const tone = edgeToneClass(entry.node);
          return (
            <g key={`edge:${entry.key}`}>
              <path
                d={edge}
                className={`relay-orbit-edge ${tone}${animated && tone === "is-checking" ? " is-animated" : ""}${selected ? " is-active" : ""}${dim ? " is-dim" : ""}`}
              />
              {agents.map(({ agent, at: agentAt }) => (
                <line
                  key={`link:${agent.key}`}
                  x1={at.x}
                  y1={at.y}
                  x2={agentAt.x}
                  y2={agentAt.y}
                  className={`relay-orbit-agent-link${agent.agent?.state === "blocked" ? " is-blocked" : agent.agent?.state === "working" ? " is-working" : ""}`}
                />
              ))}
            </g>
          );
        })}

        {particles.length > 0 && (
          <g style={{ pointerEvents: "none" }} aria-hidden="true">
            {particles.map(({ key, path, index }) => (
              <circle key={`particle:${key}`} r={2.8} className="relay-orbit-particle" opacity={0.85}>
                <animateMotion
                  dur={`${PARTICLE_SECONDS}s`}
                  begin={`${-((index * 0.41) % PARTICLE_SECONDS)}s`}
                  repeatCount="indefinite"
                  path={path}
                />
              </circle>
            ))}
          </g>
        )}

        {showAgents && placed.flatMap(({ agents }) =>
          agents.map(({ agent, at }) => {
            const label = agent.agent ? agent.agent.label : t("+{n} more", { n: agent.foldedCount });
            const initial = agent.agent ? agent.agent.initial : `+${agent.foldedCount}`;
            return (
              <g key={agent.key} transform={`translate(${at.x} ${at.y})`}>
                <title>{label}</title>
                <circle
                  r={10.5}
                  className={`relay-orbit-agent-circle${agent.agent?.state === "blocked" ? " is-blocked" : agent.agent?.state === "working" ? " is-working" : ""}`}
                />
                <text y={3.4} textAnchor="middle" className="relay-orbit-agent-initial">{initial}</text>
                <text y={agent.labelBelow ? 21 : -15} textAnchor="middle" className="relay-orbit-agent-label">
                  {truncateOrbitLabel(label, 12)}
                </text>
              </g>
            );
          }),
        )}

        {placed.map(({ entry, at }) => {
          const node = entry.node;
          const selected = node !== null && selectedId === node.id;
          const dim = selectedId !== null && !selected;
          const onActivate = () => {
            if (!node) return;
            onSelect(selected ? null : node);
          };
          const onKeyDown = (event: ReactKeyboardEvent<SVGGElement>) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onActivate();
            }
          };
          if (node === null) {
            return (
              <g
                key={entry.key}
                data-sheet-stroke="own"
                transform={`translate(${at.x} ${at.y})`}
                className="relay-orbit-node"
                onPointerDown={(event) => press(entry.key, event)}
                onPointerMove={move}
                onPointerUp={(event) => { release(event); }}
                onPointerCancel={(event) => { release(event, true); }}
              >
                <circle r={nodeRadius} className="relay-orbit-node-ring is-aggregate" />
                <text y={3.5} textAnchor="middle" className="relay-orbit-label">{`+${entry.foldedCount}`}</text>
                <text y={nodeRadius + 13} textAnchor="middle" className="relay-orbit-sub">{t("+{n} more", { n: entry.foldedCount })}</text>
              </g>
            );
          }

          const activeAgents = node.working + node.blocked;
          const isSlow = node.rttMs !== null && node.rttMs > SLOW_MS;
          const subTone = node.route === "relay" ? (isSlow ? " is-slow" : " is-relay") : "";
          return (
            <g
              key={entry.key}
              role="button"
              tabIndex={0}
              aria-pressed={selected}
              aria-label={[node.label, node.subtitle].filter(Boolean).join(", ")}
              data-orbit-node={node.id}
              data-sheet-stroke="own"
              transform={`translate(${at.x} ${at.y})`}
              className={`relay-orbit-node${node.offline ? " is-away" : ""}${dim ? " is-dim" : ""}`}
              onClick={() => { if (!consumeDragClick(entry.key)) onActivate(); }}
              onKeyDown={onKeyDown}
              onPointerDown={(event) => press(entry.key, event)}
              onPointerMove={move}
              onPointerUp={(event) => { release(event); }}
              onPointerCancel={(event) => { release(event, true); }}
            >
              <title>{[node.label, node.subtitle, node.relay].filter(Boolean).join("\n")}</title>
              <circle r={nodeRadius} className={`relay-orbit-node-ring ${ringToneClass(node, selected)}`} />
              <g className="relay-orbit-node-icon"><NodeGlyph kind={node.kind} size={layout.compact ? 13 : 14} /></g>
              {node.status !== null && <OrbitStatusGlyph state={node.status} x={statusOffset} y={statusOffset} />}
              {activeAgents > 0 && node.connected && (
                <g transform={`translate(${nodeRadius - 4} ${-(nodeRadius - 4)})`} aria-hidden="true">
                  <circle r={7} className={`relay-orbit-badge${node.blocked > 0 ? " is-attention" : ""}`} />
                  <text y={3} textAnchor="middle" className="relay-orbit-badge-text">{activeAgents > 99 ? "99+" : activeAgents}</text>
                </g>
              )}
              <text y={nodeRadius + 13} textAnchor="middle" className="relay-orbit-label">
                {truncateOrbitLabel(node.label, layout.labelChars)}
              </text>
              {node.subtitle !== "" && (
                <text y={nodeRadius + 24} textAnchor="middle" className={`relay-orbit-sub${subTone}`}>
                  {truncateOrbitLabel(node.subtitle, layout.labelChars + 4)}
                </text>
              )}
            </g>
          );
        })}

        <g transform={`translate(${layout.center.x} ${layout.center.y})`}>
          <circle r={29} className={`relay-orbit-center-ring${animated ? " is-animated" : ""}`} />
          <circle r={22} className={`relay-orbit-center-core${relayOff ? " is-off" : ""}`} />
          <g className={`relay-orbit-center-icon${relayOff ? " is-off" : ""}`}>
            <Laptop x={-9} y={-9} width={18} height={18} aria-hidden="true" />
          </g>
          <text y={40} textAnchor="middle" className="relay-orbit-label">
            {truncateOrbitLabel(model.center.label, 18)}
          </text>
          <text y={52} textAnchor="middle" className="relay-orbit-sub">
            {truncateOrbitLabel(centerSub, 22)}
          </text>
        </g>
      </svg>
    </div>
  );
}

function OrbitInspector({ node, onClear }: { readonly node: OrbitNode; readonly onClear: () => void }) {
  const t = useT();
  const active = node.working + node.blocked;
  return (
    <div className="relay-orbit-inspector" data-testid="orbit-inspector">
      <div className="relay-orbit-inspector-meta">
        {node.status !== null && <StatusDot state={node.status} size="inline" />}
        <span className="relay-orbit-inspector-name">{node.label}</span>
        <span>·</span>
        <span>{node.routeLabel}</span>
        {node.relay && <code className="relay-orbit-inspector-url">{node.relay}</code>}
        {node.rttMs !== null && (
          <span className={node.rttMs > SLOW_MS ? "connection-slow" : undefined}>{t("{n} ms", { n: node.rttMs })}</span>
        )}
        {active > 0 && <span>· {t("{n} active agents", { n: active })}</span>}
      </div>
      <button type="button" className="btn" onClick={onClear}>{t("Clear selection")}</button>
    </div>
  );
}

function OrbitFooter({ fullscreen }: { readonly fullscreen: boolean }) {
  const t = useT();
  return (
    <div className="relay-orbit-footer">
      <div className="relay-orbit-legend">
        <span className="relay-orbit-legend-item">
          <span className="relay-orbit-legend-line" aria-hidden="true" />
          {t("Direct")}
        </span>
        <span className="relay-orbit-legend-item">
          <span className="relay-orbit-legend-line is-relay" aria-hidden="true" />
          {t("Relay")}
        </span>
        <span className="relay-orbit-legend-item">
          <StatusDot state="ready" size="inline" />
          {t("Connected")}
        </span>
        <span className="relay-orbit-legend-item">
          <StatusDot state="offline" size="inline" />
          {t("Offline")}
        </span>
      </div>
      <span>{fullscreen ? t("Click a node to highlight · Esc to close") : t("Drag a node or click to highlight")}</span>
    </div>
  );
}

function RelayOrbitFullscreen({
  model,
  showAgents,
  onToggleAgents,
  selected,
  onSelect,
  onClose,
}: {
  readonly model: OrbitModel;
  readonly showAgents: boolean;
  readonly onToggleAgents: (next: boolean) => void;
  readonly selected: OrbitNode | null;
  readonly onSelect: (node: OrbitNode | null) => void;
  readonly onClose: () => void;
}) {
  const t = useT();
  const titleId = useId();
  const surface = useFocusTrap<HTMLDivElement>(true);
  usePhoneSheetBack(onClose, true);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || nativeModalOver(surface.current)) return;
      event.stopPropagation();
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, surface]);

  return createPortal(
    <div
      ref={surface}
      className="relay-orbit-fullscreen"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      data-testid="relay-orbit-fullscreen"
    >
      <div className="relay-orbit-head">
        <div className="relay-orbit-head-text">
          <span id={titleId} className="settings-label">{t("Connection map")}</span>
          <span className="relay-orbit-summary">
            {t("{connected} of {total} connected", { connected: model.center.connectedCount, total: model.center.totalCount })}
          </span>
        </div>
        <div className="relay-orbit-actions">
          <label className="relay-orbit-toggle">
            <input type="checkbox" checked={showAgents} onChange={(event) => onToggleAgents(event.target.checked)} />
            {t("Agents & motion")}
          </label>
          <button type="button" className="btn" aria-label={t("Exit fullscreen")} onClick={onClose}>
            <Minimize2 aria-hidden="true" />
            {t("Close")}
          </button>
        </div>
      </div>
      <div className="relay-orbit-fullscreen-canvas">
        <OrbitCanvas
          model={model}
          showAgents={showAgents}
          selectedId={selected?.id ?? null}
          onSelect={onSelect}
          fillHeight
        />
      </div>
      {selected !== null && <OrbitInspector node={selected} onClear={() => onSelect(null)} />}
      <OrbitFooter fullscreen />
    </div>,
    document.body,
  );
}

export interface RelayOrbitMapProps {
  readonly machines: readonly Machine[];
  readonly devices: readonly PairedDevice[];
  readonly devicesFresh?: boolean;
  readonly relayStatus: RelayStatus | null;
  readonly watching: boolean;
  readonly guest: boolean;
  readonly selectedTarget: { readonly kind: "machine" | "device"; readonly id: string } | null;
  readonly onSelectTarget: (target: { readonly kind: "machine" | "device"; readonly id: string } | null) => void;
}

export function RelayOrbitMap({
  machines,
  devices,
  devicesFresh = true,
  relayStatus,
  watching,
  guest,
  selectedTarget,
  onSelectTarget,
}: RelayOrbitMapProps) {
  const t = useT();
  const query = useContext(SettingsQuery);
  const [showAgents, setShowAgents] = useState(false);

  const model = useMemo(
    () => buildOrbitModel({ machines, devices, devicesFresh, relayStatus, watching, guest, t }),
    [machines, devices, devicesFresh, relayStatus, watching, guest, t],
  );

  if (model.nodes.length === 0) return null;

  const matched = query.length > 0 && matchesSettingsQuery(
    query,
    t("Connection map"),
    t("connection map orbit topology network relay direct"),
    model.center.label,
    ...model.nodes.flatMap((node) => [node.label, node.routeLabel]),
  );
  if (query.length > 0 && !matched) return null;

  return (
    <RelayOrbitMapContent
      model={model}
      matched={matched}
      showAgents={showAgents}
      onToggleAgents={setShowAgents}
      selectedTarget={selectedTarget}
      onSelectTarget={onSelectTarget}
    />
  );
}

/** Mounted only while the map is available so fullscreen never survives an empty-roster unmount. */
function RelayOrbitMapContent({
  model,
  matched,
  showAgents,
  onToggleAgents,
  selectedTarget,
  onSelectTarget,
}: {
  readonly model: OrbitModel;
  readonly matched: boolean;
  readonly showAgents: boolean;
  readonly onToggleAgents: (next: boolean) => void;
  readonly selectedTarget: { readonly kind: "machine" | "device"; readonly id: string } | null;
  readonly onSelectTarget: (target: { readonly kind: "machine" | "device"; readonly id: string } | null) => void;
}) {
  const t = useT();
  const [fullscreen, setFullscreen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const expandRef = useRef<HTMLButtonElement>(null);

  const selectedId = selectedTarget ? `${selectedTarget.kind}:${selectedTarget.id}` : null;
  const selectedNode = useMemo(
    () => (selectedId === null ? null : model.nodes.find((node) => node.id === selectedId) ?? null),
    [model.nodes, selectedId],
  );

  const closeFullscreen = useCallback(() => {
    setFullscreen(false);
    window.requestAnimationFrame(() => expandRef.current?.focus());
  }, []);

  const handleSelect = useCallback((node: OrbitNode | null) => {
    onSelectTarget(node === null ? null : { kind: node.targetKind, id: node.targetId });
  }, [onSelectTarget]);

  useEffect(() => {
    if (fullscreen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
      if (event.key !== "f" && event.key !== "F") return;
      if (isEditableTarget(event.target)) return;
      const card = cardRef.current;
      if (!card || nativeModalOver(card)) return;
      // Ignore F when another modal dialog sits in front of the settings dialog that holds this map.
      const ownModal = card.closest("[aria-modal='true']");
      const modals = document.querySelectorAll("[aria-modal='true']");
      if (modals.length > 0 && modals[modals.length - 1] !== ownModal) return;
      event.preventDefault();
      setFullscreen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  return (
    <SettingsGroup title={t("Connection map")} section="connection-map">
      <div ref={cardRef} className="settings-item relay-orbit-card" data-found={matched ? "" : undefined} data-testid="relay-orbit-map">
        <div className="relay-orbit-head">
          <div className="relay-orbit-head-text">
            <span className="relay-orbit-summary">
              {t("{connected} of {total} connected", { connected: model.center.connectedCount, total: model.center.totalCount })}
            </span>
          </div>
          <div className="relay-orbit-actions">
            <label className="relay-orbit-toggle">
              <input type="checkbox" checked={showAgents} onChange={(event) => onToggleAgents(event.target.checked)} />
              {t("Agents & motion")}
            </label>
            <button
              ref={expandRef}
              type="button"
              className="icon-button"
              aria-label={t("Expand map")}
              aria-haspopup="dialog"
              aria-expanded={fullscreen}
              title={t("Expand map")}
              onClick={() => setFullscreen(true)}
            >
              <Maximize2 aria-hidden="true" />
            </button>
          </div>
        </div>

        {fullscreen ? (
          <div className="settings-item">
            <p className="settings-hint">{t("Viewing in fullscreen")}</p>
          </div>
        ) : (
          <OrbitCanvas
            model={model}
            showAgents={showAgents}
            selectedId={selectedNode?.id ?? null}
            onSelect={handleSelect}
          />
        )}

        {selectedNode !== null && !fullscreen && <OrbitInspector node={selectedNode} onClear={() => handleSelect(null)} />}
        <OrbitFooter fullscreen={false} />
      </div>

      {fullscreen && (
        <RelayOrbitFullscreen
          model={model}
          showAgents={showAgents}
          onToggleAgents={onToggleAgents}
          selected={selectedNode}
          onSelect={handleSelect}
          onClose={closeFullscreen}
        />
      )}
    </SettingsGroup>
  );
}

import { memo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";

import type { BoardAgent, BoardRest } from "./layout.ts";
import { boardFrames } from "./layout.ts";
import { BOARD } from "./palette.ts";
import { scene, sceneLayout, type Px, type SceneOptions } from "./scene.ts";

/** one of scene.ts's rectangles; its .loop() becomes office.css's keyframes in steps */
function Rect({ x, y, w, h, c, fade, rise }: Px) {
  if (fade) return <rect className="office-blink" x={x} y={y} width={w} height={h} fill={c}
    style={{ "--office-from": fade.from, "--office-to": fade.to, "--office-period": `${fade.ms}ms` } as CSSProperties} />;
  if (rise) return <rect className="office-rise" x={x} y={y} width={w} height={h} fill={c}
    style={{ "--office-by": `${-rise.by}px`, "--office-steps": rise.by / 2, "--office-period": `${rise.ms}ms` } as CSSProperties} />;
  return <rect x={x} y={y} width={w} height={h} fill={c} />;
}

type RoomProps = Omit<SceneOptions, "now"> & { width: number; height: number; minute: number };

/** scene.js's wall and floor behind the desks, redrawn when the size, the minute or the counts change */
export const OfficeRoom = memo(function OfficeRoom({ width, height, minute, ...options }: RoomProps) {
  const { px, labels } = scene(width, height, { ...options, now: new Date(minute) });
  return <svg className="fork-office-room" width={width} height={height} viewBox={`0 0 ${width} ${height}`} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    {px.map((p, i) => <Rect key={i} {...p} />)}
    {labels.map(({ x, y, w, h, text, size, color }, i) => <text key={`t${i}`} className="fork-office-label" x={x + w / 2} y={y + h / 2} fontSize={size} fill={color}
      textAnchor="middle" dominantBaseline="central">{text}</text>)}
  </svg>;
});

/**
 * The board's frames, stepped by the clock as main.js's are: a run starts at the frame the time of day is on, so new
 * words come in where the cycle is, not from its first frame. A new run is a new element, its own start.
 */
function BoardFrames({ frames }: { frames: readonly string[] }) {
  const [delay] = useState(() => -(Date.now() % (frames.length * 250)));
  return <span className="fork-office-board-frames" style={{ animationDelay: `${delay}ms` }}>{frames.map((frame, i) => <span key={i}>{frame}</span>)}</span>;
}

/** how far each key that scrolls a list moves the open board's lines: the board keeps the focus, its panel scrolls */
function boardScroll(panel: HTMLElement, key: string): number | null {
  const page = panel.clientHeight * 0.875;
  switch (key) {
    case "ArrowDown": return panel.scrollTop + 40;
    case "ArrowUp": return panel.scrollTop - 40;
    case "PageDown": return panel.scrollTop + page;
    case "PageUp": return panel.scrollTop - page;
    case "End": return panel.scrollHeight;
    case "Home": return 0;
    default: return null;
  }
}

/**
 * main.js's wallBoard(): an amber dot-matrix strip under the windows, cycling through who finished and when, red and
 * still while someone needs you. Its 250 ms frames are one column of lines that office.css steps through. A tap or a key opens
 * its lines whole under it, as its tooltip and label give them, scrolling what the office has no room for, by the
 * wheel, a finger or the arrow, Page, Home and End keys.
 */
export function OfficeBoard({ width, room, office, agents, load, now, rest }: { width: number; room: number; office: number; agents: readonly BoardAgent[]; load: number; now: number; rest?: BoardRest }) {
  const [open, setOpen] = useState(false);
  const full = useRef<HTMLSpanElement>(null);
  const B = sceneLayout(width, room, room).board;
  if (B === null) return null;
  const { needs, frames, still, lines } = boardFrames(agents, load, B.w - 8, now, rest);
  return <button type="button" className="fork-office-board" data-needs={needs ? "true" : undefined} aria-label={lines.join(" · ")} title={lines.join("\n")}
    aria-expanded={open} onClick={() => setOpen(!open)} onBlur={() => setOpen(false)} onKeyDown={(event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
      const top = full.current ? boardScroll(full.current, event.key) : null;
      if (top === null || !full.current) return;
      event.preventDefault();
      full.current.scrollTop = top;
    }}
    style={{ left: B.x, top: B.y, width: B.w, height: B.h, "--office-frames": frames.length } as CSSProperties}>
    <svg width={B.w + 4} height={B.h + 8} viewBox={`${-2} ${-6} ${B.w + 4} ${B.h + 8}`} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <rect x={-2} y={-2} width={B.w + 4} height={B.h + 4} fill={BOARD.bezel} />
      <rect x={0.5} y={0.5} width={B.w - 1} height={B.h - 1} fill={BOARD.face} stroke={needs ? BOARD.edgeNeeds : BOARD.edge} />
      {[4, 8, 12].map((y) => <rect key={y} x={1} y={y} width={B.w - 2} height={1} fill={BOARD.scan} />)}
      <rect x={1} y={-5} width={2} height={2} fill={BOARD.stud} />
      <rect x={B.w - 3} y={-5} width={2} height={2} fill={BOARD.stud} />
    </svg>
    <span className="fork-office-board-text" aria-hidden="true" style={{ color: needs ? BOARD.needs : BOARD.text }}>
      <BoardFrames key={frames.join("\n")} frames={frames} />
      <span className="fork-office-board-still">{still}</span>
    </span>
    {open && <span ref={full} className="fork-office-board-full" aria-hidden="true" style={{ maxHeight: Math.max(24, office - (B.y + B.h + 4) - 4), background: BOARD.face, borderColor: needs ? BOARD.edgeNeeds : BOARD.edge, color: needs ? BOARD.needs : BOARD.text }}>
      {lines.map((line, i) => <span key={i}>{line}</span>)}
    </span>}
  </button>;
}

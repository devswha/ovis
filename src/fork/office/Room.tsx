import { memo, useEffect, useRef, useState, type KeyboardEvent } from "react";

import type { BoardAgent, BoardRest } from "./layout.ts";
import { BOARD_LINE, boardFrames } from "./layout.ts";
import { BOARD_H } from "./scene.ts";
import { BOARD } from "./palette.ts";
import { swing, useLoop } from "./loop.ts";
import { lifted, scene, sceneLayout, type Px, type SceneOptions } from "./scene.ts";

/** one of scene.ts's rectangles on the layer over the room: its .loop() in steps, on the GPU (loop.ts) */
function Light({ x, y, w, h, c, fade, rise }: Px) {
  const ref = useLoop<HTMLElement>(fade ? swing("opacity", fade.from, fade.to, fade.ms)
    // the cooler's bubble: up by its rise, 2px a step, then from the bottom again
    : rise ? { keyframes: [{ transform: "translateY(0)" }, { transform: `translateY(${-rise.by}px)` }], duration: rise.ms, easing: `steps(${rise.by / 2})` } : null);
  return <i ref={ref} style={{ left: x, top: y, width: w, height: h, background: c }} />;
}

type RoomProps = Omit<SceneOptions, "now"> & { width: number; height: number; minute: number };

/**
 * scene.js's wall and floor behind the desks, redrawn when the size, the minute or the counts change. What blinks or rises
 * lies on a layer of its own over the still room, with what was drawn over it (scene.ts's lifted), and the words over all.
 */
export const OfficeRoom = memo(function OfficeRoom({ width, height, minute, ...options }: RoomProps) {
  const { px, labels } = scene(width, height, { ...options, now: new Date(minute) });
  const up = lifted(px);
  const frame = { className: "fork-office-room", width, height, viewBox: `0 0 ${width} ${height}`, shapeRendering: "crispEdges", "aria-hidden": true, focusable: false } as const;
  return <>
    <svg {...frame}>{px.map((p, i) => up[i] ? null : <rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} fill={p.c} />)}</svg>
    <span className="fork-office-lights" aria-hidden="true">{px.map((p, i) => up[i] ? <Light key={i} {...p} /> : null)}</span>
    {labels.length > 0 && <svg {...frame}>
      {labels.map(({ x, y, w, h, text, size, color }, i) => <text key={i} className="fork-office-label" x={x + w / 2} y={y + h / 2} fontSize={size} fill={color}
        textAnchor="middle" dominantBaseline="central">{text}</text>)}
    </svg>}
  </>;
});

/**
 * The board's frames, stepped by the clock as main.js's are: a run starts at the frame the time of day is on, so new
 * words come in where the cycle is, not from its first frame. A new run is a new element, its own start.
 */
function BoardFrames({ frames }: { frames: readonly string[] }) {
  const held = frames.every((frame) => frame === frames[0]);
  const [at] = useState(() => Date.now() % (frames.length * 250));
  const ref = useLoop<HTMLSpanElement>(held ? null : { keyframes: [{ transform: "translateY(0)" }, { transform: `translateY(${-frames.length * BOARD_LINE}px)` }],
    duration: frames.length * 250, easing: `steps(${frames.length})`, at });
  // one panel that fits is one line, held: nothing to step through
  if (held) return <span className="fork-office-board-frames is-held"><span>{frames[0]}</span></span>;
  return <span ref={ref} className="fork-office-board-frames">{frames.map((frame, i) => <span key={i}>{frame}</span>)}</span>;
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

/** a workspace the board's list opens: its name, what its agents are doing, and whether the office shows it now */
export interface BoardPlace { key: string; label: string; note: string; current: boolean; onOpen(): void }

/**
 * main.js's wallBoard(): an amber dot-matrix strip under the windows, cycling through who finished and when, red and
 * still while someone needs you. Its 250 ms frames are one column of lines that office.css steps through. A tap or a key
 * opens a list under it: with `places`, workspace choices that filter the office or open a workspace;
 * otherwise its lines whole, as its tooltip and label give them, scrolling what the office has no room for, by the wheel, a
 * finger or the arrow, Page, Home and End keys.
 */
export function OfficeBoard({ width, room, office, agents, load, now, rest, places }: { width: number; room: number; office: number; agents: readonly BoardAgent[]; load: number; now: number; rest?: BoardRest; places?: readonly BoardPlace[] }) {
  const [open, setOpen] = useState(false);
  const spot = useRef<HTMLDivElement>(null);
  // a press anywhere else closes it; a press in its list does not, so a finger can pick a workspace
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent): void => { if (!spot.current?.contains(event.target as Node)) setOpen(false); };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [open]);
  const scene = sceneLayout(width, room, room);
  const B = scene.board ?? (places ? { x: 12, y: scene.base - BOARD_H - 8, w: width - 24, h: BOARD_H } : null);
  if (B === null) return null;
  const { needs, frames, still, lines } = boardFrames(agents, load, B.w - 8, now, rest);
  const panel = { maxHeight: Math.max(24, office - (B.y + B.h + 4) - 4), background: BOARD.face, borderColor: needs ? BOARD.edgeNeeds : BOARD.edge, color: needs ? BOARD.needs : BOARD.text };
  return <div ref={spot} className="fork-office-board-spot" style={{ left: B.x, top: B.y, width: B.w, height: B.h }}
    onBlur={(event) => { if (event.relatedTarget !== null && !event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false); }}
    onKeyDown={(event: KeyboardEvent) => { if (event.key === "Escape" && open) { setOpen(false); spot.current?.querySelector<HTMLElement>(".fork-office-board")?.focus(); } }}>
    <button type="button" className="fork-office-board" data-needs={needs ? "true" : undefined} aria-label={lines.join(" · ")} title={lines.join("\n")}
      aria-expanded={open} aria-haspopup={places ? "true" : undefined} onClick={() => setOpen(!open)} onKeyDown={(event: KeyboardEvent) => {
        const panel = spot.current?.querySelector<HTMLElement>(".fork-office-board-full");
        if (!panel) return;
        const top = boardScroll(panel, event.key);
        if (top === null) return;
        event.preventDefault();
        panel.scrollTop = top;
      }}
>
      <svg width={B.w + 4} height={B.h + 8} viewBox={`${-2} ${-6} ${B.w + 4} ${B.h + 8}`} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
        <rect x={-2} y={-2} width={B.w + 4} height={B.h + 4} fill={BOARD.bezel} />
        <rect x={0.5} y={0.5} width={B.w - 1} height={B.h - 1} fill={BOARD.face} stroke={needs ? BOARD.edgeNeeds : BOARD.edge} />
        {[4, 8, 12, 16].map((y) => <rect key={y} x={1} y={y} width={B.w - 2} height={1} fill={BOARD.scan} />)}
        <rect x={1} y={-5} width={2} height={2} fill={BOARD.stud} />
        <rect x={B.w - 3} y={-5} width={2} height={2} fill={BOARD.stud} />
      </svg>
      <span className="fork-office-board-text" aria-hidden="true" style={{ color: needs ? BOARD.needs : BOARD.text }}>
        <BoardFrames key={frames.join("\n")} frames={frames} />
        <span className="fork-office-board-still">{still}</span>
      </span>
    </button>
    {open && (places
      ? <ul className="fork-office-board-full fork-office-places" style={{ ...panel, color: BOARD.text }}>
        {places.map((place) => <li key={place.key}>
          <button type="button" className="fork-office-place" aria-current={place.current ? "true" : undefined} onClick={() => { setOpen(false); spot.current?.querySelector<HTMLElement>(".fork-office-board")?.focus({ preventScroll: true }); if (!place.current) place.onOpen(); }}>
            <span className="fork-office-place-name">{place.label}</span>
            {place.note && <span className="fork-office-place-note" style={{ color: place.note.includes("NEED") ? BOARD.needs : undefined }}>{place.note}</span>}
          </button>
        </li>)}
      </ul>
      : <span className="fork-office-board-full" aria-hidden="true" style={panel}>
        {lines.map((line, i) => <span key={i}>{line}</span>)}
      </span>)}
  </div>;
}

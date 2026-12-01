import { Fragment, type ReactNode } from "react";

import { pop, swing, useLoop } from "./loop.ts";
import { BUBBLE } from "./palette.ts";

/*
 * The office pets, ported from Pixel HQ's mods/company-agents/duck.js (MIT, see THIRD_PARTY_NOTICES.md): the same
 * pixel rectangles in the same units, with the body group's origin at 0,0 and the desk props reaching left of it.
 * Its .loop() motions use the Web Animations API (loop.ts), in steps, and stop under reduced motion. Only the pets keep their
 * own colors: each is its harness's, as in Pixel HQ.
 */

export type Species = "herald" | "crab" | "bot" | "penguin" | "arch" | "sheep";
/** working types, blocked waves with the "!", done celebrates, anything else has the coffee break */
export type Mood = "stab" | "angry" | "happy" | "content";

interface Look { body: string; shade: string; eye: string; badge: string; wings?: true; bot?: true; screen?: string; glyph?: string; round?: true; arch?: true; face?: string; legs?: readonly number[]; legW?: number }

const SPECIES: Record<Species, Look> = {
  herald: { body: "#2F3346", shade: "#22263A", eye: "#F5F1E6", badge: "#E8B04A", wings: true },
  crab: { body: "#D97757", shade: "#B5593B", eye: "#2A1A14", badge: "#F4E9DC" },
  bot: { body: "#5B6CF0", shade: "#4553C9", eye: "#DDE4FF", badge: "#F4E9DC", bot: true, screen: "#1B2140", glyph: "#DDE4FF", legs: [88, 152], legW: 30 },
  penguin: { body: "#35425E", shade: "#2E3A52", eye: "#1B2130", badge: "#F2A33A", round: true },
  arch: { body: "#3186FF", shade: "#E8743B", eye: "#14131f", badge: "#F4E9DC", arch: true, legs: [70, 126], legW: 54 },
  sheep: { body: "#F1E7D3", shade: "#4A3B33", eye: "#FFFFFF", badge: "#E8744F", face: "#4A3B33" },
};

/** One species per agent program, matched as duck.js's AGENTS does; pi and the rest are sheep. */
export function speciesOf(agent: string | null | undefined): Species {
  const k = (agent ?? "").toLowerCase();
  if (k.includes("hermes")) return "herald";
  if (k.includes("claude")) return "crab";
  if (k.includes("codex")) return "bot";
  if (k.includes("opencode")) return "penguin";
  if (k.includes("antigravity") || k === "agy") return "arch";
  return "sheep";
}

export function moodOf(status: string | undefined): Mood {
  return status === "working" ? "stab" : status === "blocked" ? "angry" : status === "done" ? "happy" : "content";
}

type Box = readonly [x: number, y: number, w: number, h: number, color: string];

const SHADOW_TOP = "#8C4A33", AMBER = "#F2C94C", MUG = "#F4E9DC", STEAM = "#FFFFFF", WHITE = "#ffffff";
const hexRgb = (c: string): number[] => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mixRgb = (a: string, b: string, t: number): string => `#${hexRgb(a).map((v, i) => Math.round(v + (hexRgb(b)[i]! - v) * t).toString(16).padStart(2, "0")).join("")}`;
const ramp = (stops: readonly (readonly [number, string])[], t: number): string => {
  for (let i = 1; i < stops.length; i++) if (t <= stops[i]![0]) return mixRgb(stops[i - 1]![1], stops[i]![1], (t - stops[i - 1]![0]) / (stops[i]![0] - stops[i - 1]![0]));
  return stops.at(-1)![1];
};

// Antigravity: a gradient cube head warm at the crown, a blue-green torso with its logo on the chest.
const HEAD_L = [[0, "#F4723A"], [0.38, "#F6B03A"], [0.7, "#8FCB4F"], [1, "#52C08C"]] as const;
const HEAD_R = [[0, "#F7803A"], [0.35, "#D6C24A"], [0.62, "#7BD07A"], [0.85, "#45B8A8"], [1, "#3186FF"]] as const;
const TORSO = [[0, "#3186FF"], [0.55, "#35A3C4"], [1, "#52C08C"]] as const;
const ARCH: Box[] = (() => {
  const out: Box[] = [];
  for (let y = 8; y < 44; y += 3) {
    const t = (y - 8) / 36, x0 = 62 - t * 22, x1 = 182 + t * 14;
    for (let k = 0; k < 4; k++) out.push([x0 + ((x1 - x0) / 4) * k, y, (x1 - x0) / 4 + 0.6, 3.6, mixRgb(mixRgb("#FF5A3C", "#FF9A4A", k / 3), "#FFB36A", t * 0.5)]);
  }
  for (let y = 44; y < 134; y += 6) {
    const t = (y - 44) / 90;
    out.push([40, y, 64, 6.6, ramp(HEAD_L, t)]);
    for (let k = 0; k < 4; k++) out.push([104 + k * 23, y, 23.6, 6.6, mixRgb(ramp(HEAD_R, t), ramp(HEAD_L, t), 0.35 - k * 0.1)]);
  }
  out.push([104, 44, 3, 90, "#ffffff55"], [64, 132, 122, 10, "#3186FF"], [64, 132, 122, 3, "#6FB2FF"]);
  for (let y = 142; y < 208; y += 6) out.push([68, y, 114, 6.6, ramp(TORSO, (y - 142) / 66)]);
  const logo: Box[] = [[134, 156, 8, 3, "#FC413D"], [131, 159, 14, 3, "#F5A83A"], [128, 162, 20, 3, "#9BCB4E"], [126, 165, 8, 12, "#3186FF"], [142, 165, 8, 12, "#3186FF"], [130, 165, 16, 3, "#3186FF"]];
  for (const [x, y, w, h] of logo) out.push([x - 2, y - 2, w + 4, h + 4, "#eaf6ffcc"]);
  return [...out, ...logo];
})();

// OpenCode's penguin: a round coat, a pale face and belly, a little tuft.
const runs = (inside: (x: number, y: number) => boolean, x0: number, x1: number, y0: number, y1: number, g: number, color: string | ((y: number) => string)): Box[] => {
  const out: Box[] = [];
  for (let y = y0; y < y1; y += g) {
    let start: number | null = null;
    for (let x = x0; x <= x1 + g; x += g) {
      const on = x <= x1 && inside(x + g / 2, y + g / 2);
      if (on && start === null) start = x;
      if (!on && start !== null) { out.push([start, y, x - start, g + 0.4, typeof color === "function" ? color(y) : color]); start = null; }
    }
  }
  return out;
};
const inPenguin = (x: number, y: number): boolean => (x - 125) ** 2 + (y - 112) ** 2 <= 92 ** 2;
const inPenguinFace = (x: number, y: number): boolean => (x - 98) ** 2 + (y - 90) ** 2 <= 40 ** 2 || (x - 152) ** 2 + (y - 90) ** 2 <= 40 ** 2 || ((x - 125) / 64) ** 2 + ((y - 152) / 50) ** 2 <= 1;
const PENGUIN_COAT = [[0, "#4A5B80"], [0.5, "#35425E"], [1, "#262F44"]] as const;
const PENGUIN: Box[] = [
  ...runs(inPenguin, 30, 220, 18, 206, 5, (y) => ramp(PENGUIN_COAT, (y - 20) / 184)),
  ...runs((x, y) => inPenguin(x, y) && (x - 131) ** 2 + (y - 118) ** 2 > 92 ** 2, 30, 220, 18, 206, 5, "#6479A3"),
  ...runs((x, y) => inPenguin(x, y) && inPenguinFace(x, y), 30, 220, 40, 206, 5, (y) => (y > 178 ? "#E4DFD3" : "#F7F4EC")),
  [117, 10, 10, 12, "#4A5B80"], [127, 4, 8, 12, "#4A5B80"],
];
const PENGUIN_FEET: Box[] = [[66, 206, 48, 12, "#F5A623"], [136, 206, 48, 12, "#F5A623"]];

const ROOM = 118;
const WIDTH = ROOM + 250;
const HEIGHT = 240;

/**
 * Pixel HQ's avatar of a pet (pets/*.svg): the whole pet, its claws, legs and lanyard badge, on no plate (the row is its
 * background), without the desk's props: as there, its own pose
 * and motion show its mood (the row's status mark says blocked or idle). Their 296 by 280
 * frame, made a 275-unit square about the body: 12.5 units a pixel in a 22px slot, with the body's edges on whole pixels (office.css).
 */
const AVATAR = "-12.5 -25 275 275";

const boxes = (list: readonly Box[]): ReactNode => list.map(([x, y, w, h, fill], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={fill} />);
/**
 * What moves in a pet: duck.js's .loop("top"), moved between two offsets from where it is drawn, and .loop("opacity"),
 * and a speech bubble's dot that pops in after `share` of each lap.
 * Each is a layer of its own over the still parts (Layers below), so the browser moves or fades it on the GPU and never
 * paints the pet again: a pet is hundreds of rectangles, which an animated group inside one svg repaints at every step.
 */
type Loop = { loop: "move" | "blink"; from: number; to: number; ms: number; parts: Part[] } | { loop: "pop"; share: number; ms: number; parts: Part[] };
/** the still rectangles, or a layer that moves */
type Part = ReactNode | Loop;
const isLoop = (part: Part): part is Loop => typeof part === "object" && part !== null && "loop" in part;
const Move = (from: number, to: number, ms: number, ...parts: Part[]): Loop => ({ loop: "move", from, to, ms, parts });
const Blink = (from: number, to: number, ms: number, ...parts: Part[]): Loop => ({ loop: "blink", from, to, ms, parts });

/**
 * The parts in their order, the still runs each one svg, a moving part a layer over the frame with its own svgs inside:
 * every svg has the pet's whole frame, so they lie exactly over one another. A move is in units of the frame, made a share
 * of the layer's height (the frame's), rounded to whole pixels as the svg's crisp edges drew them.
 */
function Layers({ parts, viewBox, units, still }: { parts: readonly Part[]; viewBox: string; units: number; still: boolean }): ReactNode {
  const out: ReactNode[] = [];
  let run: ReactNode[] = [];
  const flush = (): void => {
    if (run.length === 0) return;
    out.push(<svg key={out.length} className="office-pet-layer" viewBox={viewBox} shapeRendering="crispEdges" focusable="false">{run}</svg>);
    run = [];
  };
  for (const part of parts) {
    if (!isLoop(part)) { run.push(<Fragment key={run.length}>{part}</Fragment>); continue; }
    flush();
    out.push(<LoopPart key={out.length} part={part} units={units} still={still}>
      <Layers parts={part.parts} viewBox={viewBox} units={units} still={still} />
    </LoopPart>);
  }
  flush();
  return out;
}

/** a moving part's layer, its loop on the GPU (loop.ts); a still pet's holds where it is drawn */
function LoopPart({ part, units, still, children }: { part: Loop; units: number; still: boolean; children: ReactNode }) {
  const at = (v: number): string | number => part.loop !== "move" ? v : `translateY(round(nearest, ${((v / units) * 100).toFixed(4)}%, 1px))`;
  const ref = useLoop<HTMLSpanElement>(still ? null : part.loop === "pop" ? pop(part.share, part.ms) : swing(part.loop === "move" ? "transform" : "opacity", at(part.from), at(part.to), part.ms));
  return <span ref={ref} className={`office-pet-part office-${part.loop}`}>{children}</span>;
}

/**
 * A pixel speech bubble over the pet's head, its tail down to it, its three dots popping in one after another (none, one,
 * two, three) over a 1.2 s lap; under reduced motion all three show. In cells of 1 screen pixel, 2 at a desk pet's full
 * size, every edge a whole number of pixels from the frame's corner: crisp edges then keep every cell even, intern-sized too.
 */
function speechBubble({ width, height }: { width: number; height: number }): Part[] {
  const unit = Math.max(WIDTH / width, HEIGHT / height), n = Math.max(1, Math.round(height / 24)), cell = n * unit;
  const x0 = -ROOM + Math.round((125 + ROOM) / unit - 8 * n) * unit, y0 = -11 * cell;
  const at = (color: string) => ([x, y, w, h]: readonly number[]): Box => [x0 + x! * cell, y0 + y! * cell, w! * cell, h! * cell, color];
  const outline = [[1, 0, 14, 1], [0, 1, 1, 6], [15, 1, 1, 6], [1, 7, 5, 1], [10, 7, 5, 1], [6, 8, 1, 1], [9, 8, 1, 1], [7, 9, 2, 1]].map(at(BUBBLE.outline));
  const face = [[1, 1, 14, 6], [6, 7, 4, 1], [7, 8, 2, 1]].map(at(BUBBLE.face));
  return [<g className="office-bubble">{boxes([...face, ...outline])}</g>,
    ...[3, 7, 11].map((x, i): Loop => ({ loop: "pop", share: (i + 1) / 4, ms: 1200, parts: [boxes([at(BUBBLE.dot)([x, 3, 2, 2])])] }))];
}

/**
 * One pet at its desk in one mood, `height` pixels tall (its width follows, duck.js's duckWidth). As an `avatar` it is
 * the pet alone, without the desk's props, framed as Pixel HQ's pets/*.svg in a square that fills its slot (PetFace.tsx).
 */
export function Pet({ species, mood, height, avatar = false, pace = 1, speaking = false }: { species: Species; mood: Mood; height?: number; avatar?: boolean; pace?: number; speaking?: boolean }) {
  const sp = SPECIES[species];
  // duck.js's `pace`, 1 to 2: typing speeds up with every sub-agent at the desk
  const fast = (ms: number): number => Math.round(ms / Math.max(1, Math.min(2, pace)));
  const { body: BODY, shade: SHADE, eye: EYE, badge: BADGE } = sp;
  const typing = mood === "stab", waving = mood === "angry", cheer = mood === "happy", rest = mood === "content";
  const plain = !sp.bot && !sp.arch && !sp.round;

  const arch = (x: number, y: number): Box[] => [[x, y + 5, 10, 15, EYE], [x + 25, y + 5, 10, 15, EYE], [x + 5, y, 25, 10, EYE]];
  const eyes: Part | Part[] = sp.arch
    ? <>{boxes(cheer ? [[122, 80, 24, 7, EYE], [127, 73, 14, 7, EYE], [164, 80, 24, 7, EYE], [169, 73, 14, 7, EYE]]
      : rest ? [[122, 84, 26, 7, EYE], [162, 84, 26, 7, EYE]]
        : [[122, 66, 24, 32, EYE], [162, 66, 24, 32, EYE], [127, 91, 14, 7, "#2a6fdc"], [167, 91, 14, 7, "#2a6fdc"], [128, 70, 9, 9, WHITE], [168, 70, 9, 9, WHITE]])}
    {boxes([[116, 104, 22, 8, "#ef6a7e"], [170, 104, 22, 8, "#ef6a7e"]])}</>
    : sp.round
      ? <>{boxes(cheer ? [[84, 80, 6, 10, EYE], [102, 80, 6, 10, EYE], [88, 74, 16, 6, EYE], [144, 80, 6, 10, EYE], [162, 80, 6, 10, EYE], [148, 74, 16, 6, EYE]]
        : rest ? [[84, 84, 24, 5, EYE], [144, 84, 24, 5, EYE]]
          : [[86, 68, 20, 28, EYE], [146, 68, 20, 28, EYE], [89, 71, 8, 8, WHITE], [149, 71, 8, 8, WHITE], [99, 87, 4, 4, "#ffffffaa"], [159, 87, 4, 4, "#ffffffaa"]])}
      {boxes([[114, 100, 22, 7, "#F5A623"], [118, 107, 14, 6, "#E0861C"], [62, 102, 18, 8, "#F49AA8"], [170, 102, 18, 8, "#F49AA8"]])}</>
      : cheer ? boxes([...arch(48, 52), ...arch(157, 52)])
        : rest ? boxes([[52, 66, 36, 8, EYE], [152, 66, 36, 8, EYE]])
          : sp.bot ? [boxes([[64, 48, 12, 12, EYE], [76, 60, 12, 12, EYE], [88, 72, 12, 12, EYE], [76, 84, 12, 12, EYE], [64, 96, 12, 12, EYE]]),
            Blink(0.15, 1, 600, boxes([[120, 90, 38, 10, EYE]]))]
            : boxes([[55, 42, 20, 30, EYE], [164, 42, 20, 30, EYE]]);

  // Claws: typing they alternate, waving the right one goes up, cheering both flap high.
  const [LX, RX, CW] = sp.arch ? [26, 194, 30] : sp.round ? [16, 208, 26] : [0, 225, 25];
  const claws: Part[] = typing
    ? [Move(0, -12, fast(240), boxes([[LX, 122, CW, 40, SHADE]])), Move(-12, 0, fast(240), boxes([[RX, 122, CW, 40, SHADE]]))]
    : waving ? [boxes([[LX, 122, CW, 40, SHADE]]), Move(-7, 11, 480, boxes([[RX, 55, CW, 85, SHADE]]))]
      : cheer ? [Move(-10, 10, 300, boxes([[LX, 60, CW, 80, SHADE]])), Move(10, -10, 300, boxes([[RX, 60, CW, 80, SHADE]]))]
        : [boxes([[LX, 122, CW, 40, SHADE], [RX, 122, CW, 40, SHADE]])];

  const body = sp.arch ? boxes(ARCH) : sp.round ? boxes(PENGUIN) : sp.bot
    ? boxes([[25, 24, 200, 104, BODY], [55, 2, 56, 30, BODY], [122, 0, 64, 34, BODY], [176, 12, 40, 24, BODY], [25, 128, 200, 72, BODY], [40, 30, 34, 10, "#8E9CFF"],
      [46, 36, 158, 78, sp.screen!], [96, 142, 58, 40, sp.screen!], [104, 150, 8, 8, sp.glyph!], [112, 158, 8, 8, sp.glyph!], [104, 166, 8, 8, sp.glyph!], [126, 164, 20, 6, sp.glyph!]])
    : <>{boxes([[25, 0, 200, 200, BODY]])}{sp.face && boxes([[64, 22, 112, 88, sp.face], [14, 40, 26, 18, sp.face], [200, 40, 26, 18, sp.face]])}</>;

  // Hermes: a gold helmet with a white wing on each side, flapping fast when cheering.
  const wing = (side: -1 | 1): Box[] => {
    const x = (v: number, w: number): number => (side < 0 ? v : 250 - v - w);
    return [[x(0, 25), 2, 25, 10, "#F5F1E6"], [x(5, 20), 12, 20, 10, "#F5F1E6"], [x(11, 14), 22, 14, 8, "#C9C3B4"]];
  };
  const crown = sp.wings && boxes([[25, 0, 200, 24, "#E8B04A"], [25, 24, 200, 6, "#B8862E"], [115, 0, 20, 24, "#F4CB6E"]]);
  const helmet: Part[] = sp.wings ? [crown, Move(0, -5, cheer ? 240 : typing ? fast(520) : 1100, boxes([...wing(-1), ...wing(1)]))] : [];

  // the company badge on a lanyard
  const badge = plain && boxes([[181, 82, 6, 38, SHADOW_TOP], [163, 120, 42, 56, BADGE], [163, 120, 42, 12, SHADOW_TOP], [174, 140, 20, 16, SHADE], [170, 162, 28, 6, SHADE]]);

  const lid: Box[] = sp.arch
    ? [[120, 130, 12, 4, "#FC413D"], [116, 134, 20, 4, "#F5A83A"], [112, 138, 28, 4, "#9BCB4E"], [110, 142, 10, 12, "#3186FF"], [132, 142, 10, 12, "#3186FF"], [114, 142, 24, 4, "#3186FF"]]
    : [[126, 128, 6, 4, WHITE], [114, 134, 24, 4, WHITE], [110, 138, 32, 12, WHITE], [114, 150, 24, 6, WHITE], [138, 138, 6, 6, "#c9ced6"]];
  const bar = (x: number): Box[] => [[x, 6, 16, 52, AMBER], [x, 66, 16, 16, AMBER]];
  const star = (x: number, y: number): Box[] => [[x, y + 12, 36, 12, AMBER], [x + 12, y, 12, 36, AMBER]];
  const props: Part[] = typing
    // behind a laptop: the lid with its glowing logo, the screen's light on the face
    ? [Blink(0.06, 0.2, fast(900), boxes([[40, 56, 170, 44, "#8fd0ff"]])),
      boxes([[36, 100, 178, 88, "#c9ced6"], [36, 100, 178, 4, "#e6e9ee"], [36, 184, 178, 4, "#a7adb8"], [36, 104, 4, 80, "#d9dde3"], [210, 104, 4, 80, "#a7adb8"]]),
      Blink(0.55, 1, 1400, boxes(lid)),
      boxes([[22, 188, 206, 10, "#aeb4c0"], [22, 198, 206, 4, "#8d93a0"]])]
    : waving ? [Blink(0.25, 1, 560, boxes(bar(-70)))]
      : cheer ? [Blink(0.2, 1, 420, boxes([...star(-80, 20), ...star(-46, 78)]))]
        : [Blink(0.1, 0.8, 1500, boxes([[-76, 96, 8, 28, STEAM], [-56, 84, 8, 36, STEAM]])),
          boxes([[-86, 132, 56, 54, MUG], [-30, 142, 16, 28, MUG], [-76, 142, 36, 8, "#6B3F2A"]])];

  const legs: Part[] = sp.round
    ? PENGUIN_FEET.map((foot, i) => cheer ? Move(i % 2 ? -8 : 0, i % 2 ? 0 : -8, 600, boxes([foot])) : <g key={i}>{boxes([foot])}</g>)
    : (sp.legs ?? [45, 90, 145, 190]).map((x, i) => cheer ? Move(i % 2 ? -6 : 0, i % 2 ? 0 : -6, 600, boxes([[x, 200, sp.legW ?? 22, 40, SHADE]]))
      : <g key={i}>{boxes([[x, 200, sp.legW ?? 22, 40, SHADE]])}</g>);

  const bob = cheer ? { from: 0, to: -18, ms: 300 } : typing ? { from: 0, to: 3, ms: fast(480) } : { from: 0, to: 7, ms: 1200 };
  const viewBox = avatar ? AVATAR : `${-ROOM} 0 ${WIDTH} ${HEIGHT}`;
  const size = avatar ? undefined : { width: Math.round(((height ?? HEIGHT) * WIDTH) / HEIGHT), height: height ?? HEIGHT };
  const parts: Part[] = [...legs, Move(bob.from, bob.to, bob.ms, ...claws, body, ...helmet, ...[eyes].flat(), badge, ...(avatar ? [] : props), ...(speaking && size ? speechBubble(size) : []))];
  return <span className={`office-pet${avatar ? " is-avatar" : ""}`} data-species={species} data-mood={mood} style={size} aria-hidden="true">
    <Layers parts={parts} viewBox={viewBox} units={avatar ? 275 : HEIGHT} still={avatar && rest} />
  </span>;
}

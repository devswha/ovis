/*
 * Pixel HQ's office wall and floor, ported from mods/company-agents/scene.js (MIT, see THIRD_PARTY_NOTICES.md): the same
 * rectangles on the same 4px grid, as data that Room.tsx draws. Its .loop() motions are `fade` and `rise` here, CSS keyframes
 * in steps (office.css). Every color is an Ovis token or a mix of tokens (palette.ts), so the room follows the theme live.
 */
import { alpha, BODY, CITY, CLOCK, COOLER, DESKTOP, GEAR, LED, LIGHTS, CODE, PLANT, POOL, ROOM, SCREEN, SIGN, SKY, STRIP, WINDOW } from "./palette.ts";

export interface Fade { from: number; to: number; ms: number }
/** one rectangle; `fade` blinks its opacity, `rise` moves it up by that many pixels and starts again */
export interface Px { x: number; y: number; w: number; h: number; c: string; fade?: Fade; rise?: { by: number; ms: number } }
/** a text the wall shows, centered in its box */
export interface Label { x: number; y: number; w: number; h: number; text: string; size: number; color: string }

const U = 4;
export const snap = (v: number): number => Math.round(v / U) * U;
const r = (x: number, y: number, w: number, h: number, c: string, fade?: Fade): Px => (fade ? { x, y, w, h, c, fade } : { x, y, w, h, c });
const rnd = (i: number): number => { const v = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };
const f = (from: number, to: number, ms: number): Fade => ({ from, to, ms });

function ellipse(cx: number, cy: number, rx: number, ry: number, c: string): Px[] {
  const out: Px[] = [];
  for (let dy = -ry; dy < ry; dy += U) {
    const half = snap(rx * Math.sqrt(Math.max(0, 1 - ((dy + U / 2) / ry) ** 2)));
    if (half > 0) out.push(r(cx - half, cy + dy, half * 2, U, c));
  }
  return out;
}

const G = GEAR;

/** the server rack: a cabinet, its fans on top and a unit per 11px, `load` of them blinking green, one per sub-agent at work */
function rack(o: Px[], x: number, w: number, base: number, load: number): void {
  const top = 8, rw = w >= 64 ? snap(Math.min(28, w * 0.34)) : snap(w), rh = snap(Math.min(base - top, 80)), rt = base - rh;
  o.push(r(x - 2, rt - 2, rw + 4, rh + 2, G.ink), r(x, rt, rw, rh, G.body), r(x + rw - 3, rt, 3, rh, G.deep), r(x, rt, 1, rh, G.rim),
    r(x, rt, rw, 3, G.rim), r(x + 3, rt + 4, rw - 8, 5, G.ink), r(x + 3, rt + 4, rw - 8, 1, G.glint), r(x, base - 5, rw, 5, G.deep), r(x + 1, base - 1, 4, 1, G.glint), r(x + rw - 5, base - 1, 4, 1, G.glint));
  for (let c = 0; c < Math.floor((rw - 12) / 2); c++) { const h = 1 + Math.floor(rnd(c * 3 + 1) * 3); o.push(r(x + 5 + c * 2, rt + 8 - h, 1, h, c % 4 === 3 ? SCREEN.warn : SCREEN.ok)); }
  o.push(r(x - 6, rt - 4, rw + 12, rh + 4, G.glow));
  const units = Math.max(3, Math.floor((rh - 22) / 11));
  for (let k = 0; k < units; k++) {
    const uy = rt + 11 + k * 11, ux = x + 3, uw = rw - 8, kind = k % 4, ledC = LIGHTS[[2, 2, 0, 3, 2, 1][k % 6]!]!;
    o.push(r(ux, uy, uw, 9, G.unit), r(ux, uy, uw, 1, G.glint), r(ux, uy + 8, uw, 1, G.ink));
    if (kind === 0) for (let b = 0; b < Math.min(3, Math.floor((uw - 10) / 5)); b++) o.push(r(ux + 8 + b * 5, uy + 2, 4, 5, G.raised), r(ux + 8 + b * 5, uy + 2, 4, 1, G.glint));
    else if (kind === 1) for (let v = 0; v < Math.floor((uw - 10) / 3); v++) o.push(r(ux + 8 + v * 3, uy + 2, 1, 5, G.deep));
    else if (kind === 3) for (let q = 0; q < Math.floor((uw - 10) / 3); q++) {
      o.push(r(ux + 8 + q * 3, uy + 6, 2, 1, G.deep), r(ux + 8 + q * 3, uy + 3, 2, 3, rnd(k * 9 + q) > 0.5 ? SCREEN.ok : LED.warn, (q + k) % 3 === 0 ? f(0.2, 1, 350 + ((q * 170 + k * 90) % 500)) : undefined));
    }
    else for (let fan = 0; fan < (uw >= 28 ? 2 : 1); fan++) o.push(r(ux + 8 + fan * 8, uy + 2, 5, 5, G.deep), r(ux + 9 + fan * 8, uy + 3, 3, 3, G.raised));
    o.push(r(ux + 1, uy + 2, 5, 5, alpha(ledC, 20)));
    const busy = k < load;
    o.push(r(ux + 2, uy + 3, 3, 3, busy ? SCREEN.ok : ledC, busy ? f(0.15, 1, 220 + ((k * 97) % 240)) : k % 3 === 1 ? f(0.25, 1, 700 + k * 230) : undefined));
  }
  if (w < 64) return;
  // the speaker on top, silent: Ovis plays no music
  const sx = x + 3, sy = rt - 11;
  o.push(r(sx, sy + 2, 18, 9, G.raised), r(sx + 4, sy, 10, 2, G.glint), r(sx + 2, sy + 4, 4, 5, G.deep), r(sx + 3, sy + 5, 2, 3, G.glint),
    r(sx + 12, sy + 4, 4, 5, G.deep), r(sx + 13, sy + 5, 2, 3, G.glint), r(sx + 7, sy + 4, 4, 4, G.ink), r(sx + 15, sy - 3, 1, 3, SCREEN.info), r(sx + 8, sy + 2, 2, 1, G.bright));
}

/** the tech corner's desk beside the rack: a slim desk, a monitor running code over a live log, a keyboard, a mouse and a mug */
function techDesk(o: Px[], x: number, w: number, base: number): void {
  const top = 8, rw = snap(Math.min(28, w * 0.34));
  const mx = x + rw + 6, mw = snap(w - rw - 6), deskY = base - 17;
  const mh = Math.max(24, Math.min(deskY - top - 20, Math.round(mw * 0.8)));
  const my = deskY - 11 - mh, sy = my + mh + 3, mid = mx + Math.floor(mw / 2), kw = Math.min(mw - 16, 26);
  o.push(r(mx - 4, my - 6, mw + 8, mh + 12, STRIP.screenGlow), r(mx - 6, base, mw + 12, 2, G.pad),
    r(mx - 5, deskY, mw + 10, 3, DESKTOP.top), r(mx - 5, deskY, mw + 10, 1, DESKTOP.edge), r(mx - 5, deskY + 3, mw + 10, 1, DESKTOP.front),
    r(mx - 5, base - 3, mw + 10, 3, STRIP.glow), r(mx - 2, deskY + 4, 2, base - deskY - 4, G.raised), r(mx + mw, deskY + 4, 2, base - deskY - 4, G.raised),
    r(mx - 4, base - 1, 6, 1, G.raised), r(mx + mw - 2, base - 1, 6, 1, G.raised), r(mx + 1, deskY + 5, mw - 2, 2, G.deep),
    r(mx + mw - 16, deskY + 7, 14, 8, DESKTOP.paper), r(mx + mw - 16, deskY + 7, 14, 1, SCREEN.text), r(mx + mw - 13, deskY + 10, 8, 1, DESKTOP.line), r(mx + mw - 13, deskY + 13, 8, 1, DESKTOP.line),
    r(mx - 2, deskY + 4, mw + 4, 1, STRIP.a, f(0.3, 1, 2600)), r(mx - 2, deskY + 4, mw + 4, 1, STRIP.b, f(1, 0.3, 2600)),
    r(mx - 3, my - 6, mw + 6, 2, STRIP.c, f(0.2, 1, 2600)), r(mx - 3, my - 6, mw + 6, 2, STRIP.d, f(1, 0.2, 2600)),
    r(mx - 3, my - 3, mw + 6, mh + 6, G.ink), r(mid - 1, my - 2, 2, 1, G.glint), r(mx - 3, my - 3, mw + 6, 1, G.glint), r(mx, my, mw, mh, G.screen), r(mx, my + Math.floor(mh / 2), mw, Math.ceil(mh / 2), G.screenLow),
    r(mid - 2, sy, 4, deskY - sy, G.ink), r(mid - 9, deskY - 3, 18, 3, G.ink), r(mid - 9, deskY - 3, 18, 1, G.glint),
    r(mx, my, mw, 5, G.titleBar), r(mx + 2, my + 1, 3, 3, SCREEN.error), r(mx + 7, my + 1, 3, 3, SCREEN.warn), r(mx + 12, my + 1, 3, 3, SCREEN.ok), r(mx + 18, my + 1, Math.min(14, mw - 40), 4, G.screen), r(mx + mw - 12, my + 1, 9, 3, SCREEN.ok, f(0.35, 1, 1000)),
    r(mx, my + mh - 4, mw, 4, G.titleBar), r(mx + 2, my + mh - 3, 8, 2, SCREEN.info), r(mx + 12, my + mh - 3, 6, 2, SCREEN.ok, f(0.3, 1, 800)), r(mx + mw - 9, my + mh - 3, 6, 2, SCREEN.warn),
    r(mx + 3, deskY - 3, kw, 3, G.raised), r(mx + 3, deskY - 3, kw, 1, STRIP.c, f(0.3, 1, 2600)), r(mx + 3, deskY - 3, kw, 1, STRIP.d, f(1, 0.3, 2600)), r(mx + mw - 12, deskY - 2, 4, 2, DESKTOP.mouse),
    r(mx + mw - 6, deskY - 5, 5, 5, DESKTOP.mug), r(mx + mw - 1, deskY - 4, 2, 3, DESKTOP.mug), r(mx + mw - 5, deskY - 5, 3, 1, DESKTOP.coffee),
    r(mx + mw - 5, deskY - 9, 1, 3, DESKTOP.steam, f(0, 0.7, 1600)), r(mx + mw - 3, deskY - 11, 1, 3, DESKTOP.steam, f(0.6, 0, 1900)));
  // the live log under the code: finished batches green, the current one blinking amber, a progress bar and a throughput meter
  const edH = Math.floor((mh - 15) * 0.42), tY = my + 8 + edH + 2, tH = my + mh - 5 - tY;
  if (tH >= 12) {
    o.push(r(mx, tY, mw, tH, G.log), r(mx, tY, mw, 1, G.logRule));
    const logRows = Math.min(5, Math.floor((tH - 9) / 4));
    for (let l = 0; l < logRows; l++) {
      const y = tY + 3 + l * 4, cur = l === logRows - 1, wMax = Math.max(6, mw - 28), lw = 5 + Math.floor(rnd(l * 5 + 2) * (wMax - 5));
      o.push(cur ? r(mx + 2, y, 2, 2, SCREEN.warn, f(0.1, 1, 520)) : r(mx + 2, y, 2, 2, SCREEN.ok), r(mx + 6, y, 5, 2, G.glint),
        r(mx + 13, y, lw, 2, cur ? SCREEN.text : SCREEN.dim, cur ? f(0.25, 1, 330) : f(0.55, 1, 1100 + l * 370)), r(mx + mw - 8, y, 5, 2, cur ? SCREEN.warn : SCREEN.type));
    }
    const py = tY + tH - 5, segs = Math.floor((mw - 6 - 14) / 3), lit = Math.max(1, segs - 2);
    for (let q = 0; q < segs; q++) o.push(r(mx + 3 + q * 3, py, 2, 2, q < lit ? SCREEN.ok : G.titleBar, q === lit - 1 ? f(0.2, 1, 600) : undefined));
    for (let t = 0; t < 4; t++) { const h = 2 + Math.floor(rnd(t * 3 + 5) * 3); o.push(r(mx + mw - 14 + t * 3, py + 2 - h, 2, h, SCREEN.info, f(0.25, 1, 380 + t * 170))); }
  }
  const rows = Math.floor(edH / 4), indents = [0, 1, 1, 2, 2, 1, 2, 0, 1, 2, 1, 0], right = mx + mw - 9;
  for (let row = 0; row < rows; row++) {
    const ry = my + 8 + row * 4;
    o.push(r(mx + 2, ry, 2, 2, G.glint));
    if (row === 2) o.push(r(mx + 5, ry - 1, mw - 10, 4, SCREEN.strip));
    if (row % 5 === 4) continue;
    let cx = mx + 7 + indents[row % indents.length]! * 4;
    for (let part = 0; part < 3; part++) {
      const pw = 4 + Math.floor(rnd(row * 7 + part * 3) * 11);
      if (cx + pw > right) break;
      o.push(r(cx, ry, pw, 2, CODE[Math.floor(rnd(row * 11 + part * 5 + 2) * CODE.length)]!));
      cx += pw + 2;
    }
  }
  for (const [line, ms] of [[1, 1100], [3, 1500]] as const) if (line < rows) o.push(r(mx + 5, my + 7 + line * 4, mw - 10, 4, SCREEN.line, f(0.15, 1, ms)));
  for (let m = 0; m < Math.floor(edH / 3); m++) o.push(r(mx + mw - 6, my + 8 + m * 3, 2 + Math.floor(rnd(m * 4 + 1) * 3), 1, G.glint));
  o.push(r(mx + 11, my + 8 + Math.min(rows - 1, 3) * 4, 2, 2, SCREEN.cursor, f(0, 1, 900)));
}

/**
 * Which rectangles go on the layer over the room (Room.tsx): every one that blinks or rises, so the GPU fades or moves it
 * and the room is never painted again, and every later one that overlaps one there, so what was drawn over it stays over
 * it. A rising one counts where it rises to.
 */
export function lifted(px: readonly Px[]): boolean[] {
  const up: { x: number; y: number; w: number; h: number }[] = [];
  return px.map((p) => {
    const reach = p.rise ? { x: p.x, y: p.y - p.rise.by, w: p.w, h: p.h + p.rise.by } : p;
    const lift = p.fade !== undefined || p.rise !== undefined || up.some((q) => reach.x < q.x + q.w && q.x < reach.x + reach.w && reach.y < q.y + q.h && q.y < reach.y + reach.h);
    if (lift) up.push(reach);
    return lift;
  });
}

/** where the wall ends and the floor begins */
export const yHorizon = (H: number): number => snap(snap(H) * 0.3);
/** the board's height under the windows: one line of its text (layout.ts BOARD_LINE) with its bezel's room */
const BOARD_H = 20;

// The time of day from the local clock: the sky, the city, the sun or the moon and the light on the floor follow it.
const PHASES = {
  night: { sky: SKY.night, city: CITY.night, pool: POOL.night, stars: true, body: BODY.night },
  dawn: { sky: SKY.dawn, city: CITY.dawn, pool: POOL.dawn, stars: false, body: BODY.dawn },
  day: { sky: SKY.day, city: CITY.day, pool: POOL.day, stars: false, body: BODY.day },
  dusk: { sky: SKY.dusk, city: CITY.dusk, pool: POOL.dusk, stars: false, body: BODY.dusk },
} as const;
export type Phase = keyof typeof PHASES;

export function phaseOf(date: Date): { name: Phase; progress: number } {
  const h = date.getHours() + date.getMinutes() / 60;
  const name: Phase = h >= 5 && h < 7.5 ? "dawn" : h >= 7.5 && h < 17.5 ? "day" : h >= 17.5 && h < 20.5 ? "dusk" : "night";
  // how far the sun (5:00 to 20:30) or the moon (20:30 to 5:00) has crossed the sky, 0 to 1
  const progress = name === "night" ? ((h - 20.5 + 24) % 24) / 8.5 : (h - 5) / 15.5;
  return { name, progress: Math.max(0, Math.min(1, progress)) };
}

interface Window { x: number; y: number; w: number; h: number; seed: number }
export interface Box { x: number; y: number; w: number; h: number }

/** where everything on the wall is, for the drawing and for the board laid over it */
export function sceneLayout(width: number, height: number, room = height) {
  const W = snap(width), H = snap(height);
  const yH = yHorizon(room), base = yH - 8;
  const rackW = Math.max(64, Math.min(110, snap(W * 0.27))), rackX = W - rackW - 10;
  const cw = rackX - 30, x0 = 38, usable = cw - 10 - x0;
  const two = usable >= 100;
  const gap = two ? Math.max(32, snap(usable * 0.26)) : 0;
  const wA = two ? snap((usable - gap) / 2) : usable, wB = usable - wA - gap;
  const winY = snap(yH * 0.1), winH = snap(yH * 0.58);
  const wins: Window[] = [{ x: x0, w: snap(wA), seed: 1 }, ...(two ? [{ x: x0 + wA + gap, w: snap(wB), seed: 4 }] : [])].map((o) => ({ ...o, y: winY, h: winH }));
  const cx = two ? x0 + wA + Math.floor(gap / 2) : snap(W * 0.5), rr = Math.max(8, Math.min(14, Math.floor(gap / 2) - 2) || 14);
  const sign: Box | null = gap >= 44 && base - 48 >= 88 ? { x: cx - 16, y: 48, w: 32, h: 32 } : null;
  // the board: a dot-matrix strip between the plant and the water cooler, when it fits between them; under the windows,
  // or as low as the baseboard lets it on a wall too short for that (the least wall, layout.ts, still fits it under them).
  // `boardSpot` is where it goes when the office needs it anyway: on a narrow wall it reaches over the plant instead,
  // never over the cooler or the rack
  const sill = winY + winH + 4, bx = x0 - 2, bw = cw - 8 - bx, bh = BOARD_H;
  const by = snap(Math.min(base - bh - 6, sill + Math.max(6, (base - sill - bh) / 2 - 4)));
  const board: Box | null = bw >= 96 ? { x: bx, y: by, w: bw, h: bh } : null;
  const boardSpot: Box = board ?? { x: 8, y: by, w: Math.max(8, cw - 16), h: bh };
  return { W, H, yH, base, rackX, rackW, cw, wins, cx, cy: 26, rr, sign, board, boardSpot };
}

export interface SceneOptions {
  now: Date; needYou: number; load: number; shipped: number;
  /** the height whose wall Pixel HQ draws (its whole sidebar); the floor then reaches `height` */
  room: number;
  /** the sign's caption, NEED YOU in English */
  needYouWord: string;
}

/** The wall and the floor at `now`: `needYou` agents waiting, `load` sub-agents at work, `shipped` agents done. */
export function scene(width: number, height: number, { now, needYou, load, shipped, room, needYouWord }: SceneOptions): { px: Px[]; labels: Label[] } {
  const Lo = sceneLayout(width, height, room), { W, H, yH, base, wins, cx, cy, rr } = Lo;
  const ph = phaseOf(now), P = PHASES[ph.name];
  const L: Px[] = [], labels: Label[] = [];

  // back wall: a lighter band and a dark skirting (Pixel HQ's ceiling line is left out: inside Ovis's bordered card it drew a black bar)
  L.push(r(0, 0, W, yH, ROOM.wall), r(0, yH - 32, W, 24, ROOM.band), r(0, yH - 32, W, 4, ROOM.bandTop), r(0, base, W, 8, ROOM.skirting));

  // windows onto the city: the sky of the hour, stars at night, the sun or the moon crossing from the left window to the right
  for (const wn of wins) {
    L.push(r(wn.x - 4, wn.y - 4, wn.w + 8, wn.h + 8, ROOM.frame), r(wn.x, wn.y, wn.w, wn.h, P.sky));
    if (P.stars) for (let i = 0; i < 6; i++) L.push(r(wn.x + 6 + (i % 4) * snap(wn.w / 4), wn.y + 6 + snap(rnd(i + wn.seed) * wn.h * 0.3), U, U, WINDOW.star, f(0.2, 0.9, 1500 + i * 400)));
  }
  {
    let along = ph.progress * wins.reduce((n, wn) => n + wn.w - 20, 0);
    const wn = wins.find((w) => { if (along <= w.w - 20) return true; along -= w.w - 20; return false; }) ?? wins.at(-1)!;
    const bx = snap(wn.x + 10 + Math.min(along, wn.w - 20)), by = snap(wn.y + 12 + (1 - Math.sin(Math.PI * ph.progress)) * wn.h * 0.3);
    L.push(...ellipse(bx, by, 8, 8, P.body));
    if (ph.name === "day") L.push(...ellipse(bx, by, 12, 12, WINDOW.halo));
  }
  // the city: six buildings a window, a few lights on at night
  for (const wn of wins) {
    const bw = snap(wn.w / 6);
    for (let i = 0; i < 6; i++) {
      const bh = snap(14 + rnd(i + wn.seed * 7) * wn.h * 0.5), b = { x: wn.x + i * bw, y: wn.y + wn.h - bh, w: bw - 2, h: bh };
      L.push(r(b.x, b.y, b.w, b.h, P.city));
      const rows = Math.max(1, Math.min(4, Math.floor((b.h - 6) / 10)));
      for (let q = 0; q < rows * 2; q++) {
        const lx = b.x + 4 + (q % 2) * 8, ly = b.y + 6 + Math.floor(q / 2) * 10;
        if (lx + U > b.x + b.w - 1 || !P.stars || rnd(q + i * 13 + wn.seed * 5) <= 0.65) continue;
        L.push(r(lx, ly, U, U, WINDOW.light, f(0.5, 1, 2000 + q * 700)));
      }
    }
  }
  // the glass's glints, the window's cross and its sill
  for (const wn of wins) {
    for (const at of [0.16, 0.5, 0.84]) for (let s = 0; s < wn.h / 4; s++) { const gx = wn.x + at * wn.w - s * 3; if (gx > wn.x + 2 && gx + 8 < wn.x + wn.w - 2) L.push(r(gx, wn.y + s * 4, 8, 4, WINDOW.glint)); }
    L.push(r(wn.x + wn.w / 2 - 2, wn.y, 4, wn.h, ROOM.frame), r(wn.x, wn.y + wn.h / 2 - 2, wn.w, 4, ROOM.frame), r(wn.x - 8, wn.y + wn.h + 4, wn.w + 16, 5, ROOM.sill));
  }

  // the clock between the windows shows the time: an hour and a minute hand drawn in 2px steps
  const hand = (len: number, ang: number, t: number): Px[] => {
    const o: Px[] = [];
    for (let st = 1; st <= len; st += 2) o.push(r(Math.round(cx + Math.sin(ang) * st - t / 2), Math.round(cy - Math.cos(ang) * st - t / 2), t, t, CLOCK.hand));
    return o;
  };
  const mins = now.getMinutes(), hrs = (now.getHours() % 12) + mins / 60;
  L.push(...ellipse(cx, cy, rr, rr, CLOCK.rim), ...ellipse(cx, cy, rr - 4, rr - 4, CLOCK.face),
    ...hand(rr - 5, (mins / 60) * 2 * Math.PI, 2), ...hand(Math.max(3, rr - 8), (hrs / 12) * 2 * Math.PI, 3), r(cx - 2, cy - 2, 4, 4, CLOCK.center));

  // who needs you: a sign under the clock, or a small badge on it when the office is narrow
  if (needYou > 0 && Lo.sign) {
    const { x, y, w, h } = Lo.sign;
    L.push(r(x - 2, y - 2, w + 4, h + 4, SIGN.frame, f(0.35, 1, 900)), r(x, y, w, h, SIGN.face));
    labels.push({ x, y, w, h: h - 6, text: needYou > 99 ? "99+" : String(needYou), size: needYou > 9 ? 13 : 16, color: SIGN.count }, { x, y: y + h - 11, w, h: 9, text: needYouWord, size: 6.5, color: SIGN.word });
  } else if (needYou > 0) {
    const bx = cx + rr - 6, by = cy + rr - 8;
    L.push(r(bx, by, 12, 10, SIGN.frame, f(0.4, 1, 900)));
    labels.push({ x: bx, y: by, w: 12, h: 10, text: needYou > 9 ? "9+" : String(needYou), size: 7.5, color: SIGN.badgeInk });
  }

  // the water cooler on the baseboard, a bubble rising in its jug now and then
  const cw = Lo.cw;
  L.push(r(cw + 2, base - 54, 16, 22, COOLER.jug), r(cw + 4, base - 52, 4, 10, COOLER.jugLight), r(cw, base - 32, 20, 32, COOLER.body), r(cw, base - 32, 20, 4, COOLER.top), r(cw + 8, base - 24, 4, 4, COOLER.tap),
    { x: cw + 10, y: base - 36, w: 2, h: 2, c: COOLER.bubble, rise: { by: 16, ms: 2600 } });

  plant(L, base, shipped);
  rack(L, Lo.rackX, Lo.rackW, base, load);
  if (Lo.rackW >= 64) techDesk(L, Lo.rackX, Lo.rackW, base);

  // tiled floor: 24px tiles, and a pool of window light under each window
  L.push(r(0, yH, W, H - yH, ROOM.floor));
  for (let x = 0; x < W; x += 24) L.push(r(x, yH, 2, H - yH, ROOM.tile));
  for (let y = yH + 4; y < H; y += 24) L.push(r(0, y, W, 2, ROOM.tile));
  for (const wn of wins) for (let i = 0; i < 9; i++) L.push(r(wn.x + i * 6, yH + 8 + i * 8, Math.round(wn.w * 0.85), 8, P.pool));
  // scene.js frames its full-bleed floor with dark 4px strips; Ovis's card has its own border, where they read as gaps
  return { px: L, labels };
}

/** The potted tree in the left corner: a crown, and a new branch at 1, 4, 8, 13, 19 and 26 agents done; blossoms from 30. */
function plant(L: Px[], base: number, shipped: number): void {
  const { bark, dark, mid, light: lite } = PLANT, px = 6, tx = px + 12;
  const BRANCHES = [[tx, -40, tx + 1, -50, 3], [tx, -30, px + 1, -36, 2], [tx + 2, -33, px + 21, -39, 2], [tx, -42, px + 1, -50, 2],
    [tx + 2, -45, px + 22, -53, 2], [tx, -50, px + 5, -60, 2], [tx + 2, -52, px + 20, -63, 2]] as const;
  const grown = 1 + [1, 4, 8, 13, 19, 26].filter((n) => shipped >= n).length;
  L.push(r(tx, base - 40, 3, 22, bark), r(tx, base - 40, 1, 22, PLANT.barkLight), r(tx - 1, base - 22, 5, 4, bark));
  const shown = BRANCHES.slice(0, grown);
  shown.forEach(([fx, fy, ex, ey], i) => {
    if (i === 0) return;
    const n = Math.max(Math.abs(ex - fx), Math.abs(ey - fy)) / 2;
    for (let k = 0; k <= n; k++) L.push(r(Math.round(fx + ((ex - fx) * k) / n), Math.round(base + fy + ((ey - fy) * k) / n), 2, 2, bark));
  });
  // leafy clusters over the branches: a dark rounded blob, a mid layer and a few light leaves, bigger for the crown
  shown.forEach(([, , ex, ey, size], i) => {
    const ty = base + ey, w = size === 3 ? 16 : 11, h = size === 3 ? 12 : 9, x = ex - Math.floor(w / 2), y = ty - Math.floor(h / 2);
    L.push(r(x + 2, y, w - 4, h, dark), r(x, y + 2, w, h - 4, dark), r(x + 2, y + 1, w - 5, h - 4, mid), r(x + 1, y + 3, w - 4, h - 6, mid),
      r(x + 3, y + 1, 3, 2, lite), r(x + w - 6, y + 3, 3, 2, lite), r(x + 4 + (i % 3), y + h - 4, 2, 2, lite));
    if (shipped >= 30) L.push(r(x + 2 + ((i * 5) % (w - 4)), y + 1 + (i % 2) * 3, 3, 3, PLANT.blossom, f(0.55, 1, 1600 + i * 170)));
  });
  L.push(r(px + 2, base - 18, 24, 18, PLANT.pot), r(px, base - 18, 28, 4, PLANT.potRim), r(px + 4, base - 14, 20, 1, PLANT.potShade));
}

/*
 * Pixel HQ's office wall and floor, ported from mods/company-agents/scene.js (MIT, see THIRD_PARTY_NOTICES.md): the same
 * rectangles on the same 4px grid, as data that Room.tsx draws. Its .loop() motions are `fade` and `rise` here, CSS keyframes
 * in steps (office.css). The room's base surfaces (wall, band, skirting, frames, floor) are Ovis tokens (`ROOM`), tinted in
 * office.css; every prop keeps the original's colors.
 */

export interface Fade { from: number; to: number; ms: number }
/** one rectangle; `fade` blinks its opacity, `rise` moves it up by that many pixels and starts again */
export interface Px { x: number; y: number; w: number; h: number; c: string; fade?: Fade; rise?: { by: number; ms: number } }
/** a text the wall shows, centered in its box */
export interface Label { x: number; y: number; w: number; h: number; text: string; size: number; color: string }

export const ROOM = {
  wall: "var(--office-wall)", ceiling: "var(--office-ceiling)", band: "var(--office-band)", bandTop: "var(--office-band-top)",
  skirting: "var(--office-skirting)", frame: "var(--office-frame)", sill: "var(--office-sill)", floor: "var(--office-floor)",
  tile: "var(--office-tile)", edge: "var(--office-edge)",
} as const;

/** scene.js's room at night, and the same room by day for a light theme; office.css tints both toward the theme */
const ROOM_NIGHT = { wall: "#262a42", ceiling: "#161827", band: "#2c3150", "band-top": "#363c5f", skirting: "#171a2c", frame: "#0c0e1c", sill: "#7e86ad", floor: "#242843", tile: "#1c1f36", edge: "#0d0f1a" };
const ROOM_DAY = { wall: "#c9cde0", ceiling: "#9ca2bf", band: "#d6d9e8", "band-top": "#e4e6f0", skirting: "#7e86ad", frame: "#3a3f5c", sill: "#f4f6fc", floor: "#d3d6e4", tile: "#bfc3d6", edge: "#9ca2bf" };
/** the room's colors as the custom properties office.css reads (`--office-night-wall`, `--office-day-wall`, ...) */
export const ROOM_COLORS: Record<string, string> = Object.fromEntries([
  ...Object.entries(ROOM_NIGHT).map(([part, color]) => [`--office-night-${part}`, color]),
  ...Object.entries(ROOM_DAY).map(([part, color]) => [`--office-day-${part}`, color]),
]);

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

const LIGHTS = ["#f4723a", "#f9d23c", "#8fcb4f", "#37c5d6", "#c678dd", "#f38ba8"];
const CODE = ["#cba6f7", "#89b4fa", "#a6e3a1", "#f9e2af", "#f5c2e7", "#94e2d5"];

/** the server rack: a cabinet, its fans on top and a unit per 11px, `load` of them blinking green, one per sub-agent at work */
function rack(o: Px[], x: number, w: number, base: number, load: number): void {
  const top = 8, rw = w >= 64 ? snap(Math.min(28, w * 0.34)) : snap(w), rh = snap(Math.min(base - top, 80)), rt = base - rh;
  o.push(r(x - 2, rt - 2, rw + 4, rh + 2, "#0a0c1a"), r(x, rt, rw, rh, "#1a1f3d"), r(x + rw - 3, rt, 3, rh, "#12152c"), r(x, rt, 1, rh, "#2c3366"),
    r(x, rt, rw, 3, "#2c3366"), r(x + 3, rt + 4, rw - 8, 5, "#0a0d26"), r(x + 3, rt + 4, rw - 8, 1, "#3a4180"), r(x, base - 5, rw, 5, "#10132a"), r(x + 1, base - 1, 4, 1, "#3a3f66"), r(x + rw - 5, base - 1, 4, 1, "#3a3f66"));
  for (let c = 0; c < Math.floor((rw - 12) / 2); c++) { const h = 1 + Math.floor(rnd(c * 3 + 1) * 3); o.push(r(x + 5 + c * 2, rt + 8 - h, 1, h, c % 4 === 3 ? "#f9e2af" : "#a6e3a1")); }
  o.push(r(x - 6, rt - 4, rw + 12, rh + 4, "#a78bfa0b"));
  const units = Math.max(3, Math.floor((rh - 22) / 11));
  for (let k = 0; k < units; k++) {
    const uy = rt + 11 + k * 11, ux = x + 3, uw = rw - 8, kind = k % 4, ledC = LIGHTS[[2, 2, 0, 3, 2, 1][k % 6]!]!;
    o.push(r(ux, uy, uw, 9, "#252b52"), r(ux, uy, uw, 1, "#3a4180"), r(ux, uy + 8, uw, 1, "#0f1226"));
    if (kind === 0) for (let b = 0; b < Math.min(3, Math.floor((uw - 10) / 5)); b++) o.push(r(ux + 8 + b * 5, uy + 2, 4, 5, "#323a70"), r(ux + 8 + b * 5, uy + 2, 4, 1, "#4a529a"));
    else if (kind === 1) for (let v = 0; v < Math.floor((uw - 10) / 3); v++) o.push(r(ux + 8 + v * 3, uy + 2, 1, 5, "#10132a"));
    else if (kind === 3) for (let q = 0; q < Math.floor((uw - 10) / 3); q++) {
      o.push(r(ux + 8 + q * 3, uy + 6, 2, 1, "#10132a"), r(ux + 8 + q * 3, uy + 3, 2, 3, rnd(k * 9 + q) > 0.5 ? "#8fcb4f" : "#f4a23a", (q + k) % 3 === 0 ? f(0.2, 1, 350 + ((q * 170 + k * 90) % 500)) : undefined));
    }
    else for (let fan = 0; fan < (uw >= 28 ? 2 : 1); fan++) o.push(r(ux + 8 + fan * 8, uy + 2, 5, 5, "#10132a"), r(ux + 9 + fan * 8, uy + 3, 3, 3, "#323a70"));
    o.push(r(ux + 1, uy + 2, 5, 5, `${ledC}33`));
    const busy = k < load;
    o.push(r(ux + 2, uy + 3, 3, 3, busy ? "#a6e3a1" : ledC, busy ? f(0.15, 1, 220 + ((k * 97) % 240)) : k % 3 === 1 ? f(0.25, 1, 700 + k * 230) : undefined));
  }
  if (w < 64) return;
  // the speaker on top, silent: Ovis plays no music
  const sx = x + 3, sy = rt - 11;
  o.push(r(sx, sy + 2, 18, 9, "#313244"), r(sx + 4, sy, 10, 2, "#45475a"), r(sx + 2, sy + 4, 4, 5, "#181825"), r(sx + 3, sy + 5, 2, 3, "#45475a"),
    r(sx + 12, sy + 4, 4, 5, "#181825"), r(sx + 13, sy + 5, 2, 3, "#45475a"), r(sx + 7, sy + 4, 4, 4, "#11111b"), r(sx + 15, sy - 3, 1, 3, "#89b4fa"), r(sx + 8, sy + 2, 2, 1, "#585b70"));
}

/** the tech corner's desk beside the rack: a slim desk, a monitor running code over a live log, a keyboard, a mouse and a mug */
function techDesk(o: Px[], x: number, w: number, base: number): void {
  const top = 8, rw = snap(Math.min(28, w * 0.34));
  const mx = x + rw + 6, mw = snap(w - rw - 6), deskY = base - 17;
  const mh = Math.max(24, Math.min(deskY - top - 20, Math.round(mw * 0.8)));
  const my = deskY - 11 - mh, sy = my + mh + 3, mid = mx + Math.floor(mw / 2), kw = Math.min(mw - 16, 26);
  o.push(r(mx - 4, my - 6, mw + 8, mh + 12, "#89b4fa0c"), r(mx - 6, base, mw + 12, 2, "#0a0c1a66"),
    r(mx - 5, deskY, mw + 10, 3, "#dfe3f2"), r(mx - 5, deskY, mw + 10, 1, "#f4f6fc"), r(mx - 5, deskY + 3, mw + 10, 1, "#9aa1c2"),
    r(mx - 5, base - 3, mw + 10, 3, "#6fe0f01a"), r(mx - 2, deskY + 4, 2, base - deskY - 4, "#2a2e4a"), r(mx + mw, deskY + 4, 2, base - deskY - 4, "#2a2e4a"),
    r(mx - 4, base - 1, 6, 1, "#2a2e4a"), r(mx + mw - 2, base - 1, 6, 1, "#2a2e4a"), r(mx + 1, deskY + 5, mw - 2, 2, "#1c2038"),
    r(mx + mw - 16, deskY + 7, 14, 8, "#c9cee4"), r(mx + mw - 16, deskY + 7, 14, 1, "#e6e9f5"), r(mx + mw - 13, deskY + 10, 8, 1, "#7e86ad"), r(mx + mw - 13, deskY + 13, 8, 1, "#7e86ad"),
    r(mx - 2, deskY + 4, mw + 4, 1, "#6fe0f0", f(0.3, 1, 2600)), r(mx - 2, deskY + 4, mw + 4, 1, "#c4a0ff", f(1, 0.3, 2600)),
    r(mx - 3, my - 6, mw + 6, 2, "#f5c2e7", f(0.2, 1, 2600)), r(mx - 3, my - 6, mw + 6, 2, "#89dceb", f(1, 0.2, 2600)),
    r(mx - 3, my - 3, mw + 6, mh + 6, "#0a0c1a"), r(mid - 1, my - 2, 2, 1, "#4a5090"), r(mx - 3, my - 3, mw + 6, 1, "#3a3f66"), r(mx, my, mw, mh, "#10143a"), r(mx, my + Math.floor(mh / 2), mw, Math.ceil(mh / 2), "#0e1233"),
    r(mid - 2, sy, 4, deskY - sy, "#0a0c1a"), r(mid - 9, deskY - 3, 18, 3, "#0a0c1a"), r(mid - 9, deskY - 3, 18, 1, "#3a3f66"),
    r(mx, my, mw, 5, "#232a5c"), r(mx + 2, my + 1, 3, 3, "#f38ba8"), r(mx + 7, my + 1, 3, 3, "#f9e2af"), r(mx + 12, my + 1, 3, 3, "#a6e3a1"), r(mx + 18, my + 1, Math.min(14, mw - 40), 4, "#10143a"), r(mx + mw - 12, my + 1, 9, 3, "#a6e3a1", f(0.35, 1, 1000)),
    r(mx, my + mh - 4, mw, 4, "#1d2250"), r(mx + 2, my + mh - 3, 8, 2, "#89b4fa"), r(mx + 12, my + mh - 3, 6, 2, "#a6e3a1", f(0.3, 1, 800)), r(mx + mw - 9, my + mh - 3, 6, 2, "#f9e2af"),
    r(mx + 3, deskY - 3, kw, 3, "#2a2f4f"), r(mx + 3, deskY - 3, kw, 1, "#f5c2e7", f(0.3, 1, 2600)), r(mx + 3, deskY - 3, kw, 1, "#89dceb", f(1, 0.3, 2600)), r(mx + mw - 12, deskY - 2, 4, 2, "#aab4d6"),
    r(mx + mw - 6, deskY - 5, 5, 5, "#e8e2d0"), r(mx + mw - 1, deskY - 4, 2, 3, "#e8e2d0"), r(mx + mw - 5, deskY - 5, 3, 1, "#6b4430"),
    r(mx + mw - 5, deskY - 9, 1, 3, "#cdd6f4", f(0, 0.7, 1600)), r(mx + mw - 3, deskY - 11, 1, 3, "#cdd6f4", f(0.6, 0, 1900)));
  // the live log under the code: finished batches green, the current one blinking amber, a progress bar and a throughput meter
  const edH = Math.floor((mh - 15) * 0.42), tY = my + 8 + edH + 2, tH = my + mh - 5 - tY;
  if (tH >= 12) {
    o.push(r(mx, tY, mw, tH, "#080b22"), r(mx, tY, mw, 1, "#2a3270"));
    const logRows = Math.min(5, Math.floor((tH - 9) / 4));
    for (let l = 0; l < logRows; l++) {
      const y = tY + 3 + l * 4, cur = l === logRows - 1, wMax = Math.max(6, mw - 28), lw = 5 + Math.floor(rnd(l * 5 + 2) * (wMax - 5));
      o.push(cur ? r(mx + 2, y, 2, 2, "#f9e2af", f(0.1, 1, 520)) : r(mx + 2, y, 2, 2, "#a6e3a1"), r(mx + 6, y, 5, 2, "#4a529a"),
        r(mx + 13, y, lw, 2, cur ? "#e6e9f5" : "#7a84bd", cur ? f(0.25, 1, 330) : f(0.55, 1, 1100 + l * 370)), r(mx + mw - 8, y, 5, 2, cur ? "#f9e2af" : "#94e2d5"));
    }
    const py = tY + tH - 5, segs = Math.floor((mw - 6 - 14) / 3), lit = Math.max(1, segs - 2);
    for (let q = 0; q < segs; q++) o.push(r(mx + 3 + q * 3, py, 2, 2, q < lit ? "#a6e3a1" : "#1d2250", q === lit - 1 ? f(0.2, 1, 600) : undefined));
    for (let t = 0; t < 4; t++) { const h = 2 + Math.floor(rnd(t * 3 + 5) * 3); o.push(r(mx + mw - 14 + t * 3, py + 2 - h, 2, h, "#89b4fa", f(0.25, 1, 380 + t * 170))); }
  }
  const rows = Math.floor(edH / 4), indents = [0, 1, 1, 2, 2, 1, 2, 0, 1, 2, 1, 0], right = mx + mw - 9;
  for (let row = 0; row < rows; row++) {
    const ry = my + 8 + row * 4;
    o.push(r(mx + 2, ry, 2, 2, "#3a3f66"));
    if (row === 2) o.push(r(mx + 5, ry - 1, mw - 10, 4, "#ffffff0b"));
    if (row % 5 === 4) continue;
    let cx = mx + 7 + indents[row % indents.length]! * 4;
    for (let part = 0; part < 3; part++) {
      const pw = 4 + Math.floor(rnd(row * 7 + part * 3) * 11);
      if (cx + pw > right) break;
      o.push(r(cx, ry, pw, 2, CODE[Math.floor(rnd(row * 11 + part * 5 + 2) * CODE.length)]!));
      cx += pw + 2;
    }
  }
  for (const [line, ms] of [[1, 1100], [3, 1500]] as const) if (line < rows) o.push(r(mx + 5, my + 7 + line * 4, mw - 10, 4, "#a6e3a122", f(0.15, 1, ms)));
  for (let m = 0; m < Math.floor(edH / 3); m++) o.push(r(mx + mw - 6, my + 8 + m * 3, 2 + Math.floor(rnd(m * 4 + 1) * 3), 1, "#4a529a"));
  o.push(r(mx + 11, my + 8 + Math.min(rows - 1, 3) * 4, 2, 2, "#cdd6f4", f(0, 1, 900)));
}

/** where the wall ends and the floor begins */
export const yHorizon = (H: number): number => snap(snap(H) * 0.3);

// The time of day from the local clock: the sky, the city, the sun or the moon and the light on the floor follow it.
const PHASES = {
  night: { sky: "#0e1226", city: "#161b36", pool: "#ffffff07", stars: true, body: "#d9cf9a" },
  dawn: { sky: "#3d2f5e", city: "#1f2342", pool: "#ffd9a00b", stars: false, body: "#fab387" },
  day: { sky: "#4f86c6", city: "#2d3d6b", pool: "#ffffff12", stars: false, body: "#f9e2af" },
  dusk: { sky: "#5a3358", city: "#22213f", pool: "#ffb38a0b", stars: false, body: "#fab387" },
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
  // the board: a dot-matrix strip under the windows, between the plant and the water cooler, when there is room
  const sill = winY + winH + 4, bx = x0 - 2, bw = cw - 8 - bx, bh = 16;
  const board: Box | null = base - sill >= 30 && bw >= 96 ? { x: bx, y: snap(sill + Math.max(6, (base - sill - bh) / 2 - 4)), w: bw, h: bh } : null;
  return { W, H, yH, base, rackX, rackW, cw, wins, cx, cy: 26, rr, sign, board };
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

  // back wall: a lighter band, a dark skirting and a dark line under the ceiling
  L.push(r(0, 0, W, yH, ROOM.wall), r(0, 0, W, 4, ROOM.ceiling), r(0, yH - 32, W, 24, ROOM.band), r(0, yH - 32, W, 4, ROOM.bandTop), r(0, base, W, 8, ROOM.skirting));

  // windows onto the city: the sky of the hour, stars at night, the sun or the moon crossing from the left window to the right
  for (const wn of wins) {
    L.push(r(wn.x - 4, wn.y - 4, wn.w + 8, wn.h + 8, ROOM.frame), r(wn.x, wn.y, wn.w, wn.h, P.sky));
    if (P.stars) for (let i = 0; i < 6; i++) L.push(r(wn.x + 6 + (i % 4) * snap(wn.w / 4), wn.y + 6 + snap(rnd(i + wn.seed) * wn.h * 0.3), U, U, "#f5e9b0", f(0.2, 0.9, 1500 + i * 400)));
  }
  {
    let along = ph.progress * wins.reduce((n, wn) => n + wn.w - 20, 0);
    const wn = wins.find((w) => { if (along <= w.w - 20) return true; along -= w.w - 20; return false; }) ?? wins.at(-1)!;
    const bx = snap(wn.x + 10 + Math.min(along, wn.w - 20)), by = snap(wn.y + 12 + (1 - Math.sin(Math.PI * ph.progress)) * wn.h * 0.3);
    L.push(...ellipse(bx, by, 8, 8, P.body));
    if (ph.name === "day") L.push(...ellipse(bx, by, 12, 12, "#f9e2af22"));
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
        L.push(r(lx, ly, U, U, "#e0b94a", f(0.5, 1, 2000 + q * 700)));
      }
    }
  }
  // the glass's glints, the window's cross and its sill
  for (const wn of wins) {
    for (const at of [0.16, 0.5, 0.84]) for (let s = 0; s < wn.h / 4; s++) { const gx = wn.x + at * wn.w - s * 3; if (gx > wn.x + 2 && gx + 8 < wn.x + wn.w - 2) L.push(r(gx, wn.y + s * 4, 8, 4, "#ffffff0d")); }
    L.push(r(wn.x + wn.w / 2 - 2, wn.y, 4, wn.h, ROOM.frame), r(wn.x, wn.y + wn.h / 2 - 2, wn.w, 4, ROOM.frame), r(wn.x - 8, wn.y + wn.h + 4, wn.w + 16, 5, ROOM.sill));
  }

  // the clock between the windows shows the time: an hour and a minute hand drawn in 2px steps
  const hand = (len: number, ang: number, t: number): Px[] => {
    const o: Px[] = [];
    for (let st = 1; st <= len; st += 2) o.push(r(Math.round(cx + Math.sin(ang) * st - t / 2), Math.round(cy - Math.cos(ang) * st - t / 2), t, t, "#2a2d44"));
    return o;
  };
  const mins = now.getMinutes(), hrs = (now.getHours() % 12) + mins / 60;
  L.push(...ellipse(cx, cy, rr, rr, "#8e94b2"), ...ellipse(cx, cy, rr - 4, rr - 4, "#d8dcee"),
    ...hand(rr - 5, (mins / 60) * 2 * Math.PI, 2), ...hand(Math.max(3, rr - 8), (hrs / 12) * 2 * Math.PI, 3), r(cx - 2, cy - 2, 4, 4, "#c0424e"));

  // who needs you: a sign under the clock, or a small badge on it when the office is narrow
  if (needYou > 0 && Lo.sign) {
    const { x, y, w, h } = Lo.sign;
    L.push(r(x - 2, y - 2, w + 4, h + 4, "#f38ba8", f(0.35, 1, 900)), r(x, y, w, h, "#3b1d2b"));
    labels.push({ x, y, w, h: h - 6, text: needYou > 99 ? "99+" : String(needYou), size: needYou > 9 ? 13 : 16, color: "#f38ba8" }, { x, y: y + h - 11, w, h: 9, text: needYouWord, size: 6.5, color: "#f5c2e7" });
  } else if (needYou > 0) {
    const bx = cx + rr - 6, by = cy + rr - 8;
    L.push(r(bx, by, 12, 10, "#f38ba8", f(0.4, 1, 900)));
    labels.push({ x: bx, y: by, w: 12, h: 10, text: needYou > 9 ? "9+" : String(needYou), size: 7.5, color: "#2a0f16" });
  }

  // the water cooler on the baseboard, a bubble rising in its jug now and then
  const cw = Lo.cw;
  L.push(r(cw + 2, base - 54, 16, 22, "#6fa8d6"), r(cw + 4, base - 52, 4, 10, "#a9d0ee"), r(cw, base - 32, 20, 32, "#b7bfd6"), r(cw, base - 32, 20, 4, "#d3d8ea"), r(cw + 8, base - 24, 4, 4, "#e8744f"),
    { x: cw + 10, y: base - 36, w: 2, h: 2, c: "#e6f2fb", rise: { by: 16, ms: 2600 } });

  plant(L, base, shipped);
  rack(L, Lo.rackX, Lo.rackW, base, load);
  if (Lo.rackW >= 64) techDesk(L, Lo.rackX, Lo.rackW, base);

  // tiled floor: 24px tiles, and a pool of window light under each window
  L.push(r(0, yH, W, H - yH, ROOM.floor));
  for (let x = 0; x < W; x += 24) L.push(r(x, yH, 2, H - yH, ROOM.tile));
  for (let y = yH + 4; y < H; y += 24) L.push(r(0, y, W, 2, ROOM.tile));
  for (const wn of wins) for (let i = 0; i < 9; i++) L.push(r(wn.x + i * 6, yH + 8 + i * 8, Math.round(wn.w * 0.85), 8, P.pool));
  L.push(r(0, yH, 4, H - yH, ROOM.edge), r(W - 4, yH, 4, H - yH, ROOM.edge), r(0, H - 4, W, 4, ROOM.edge));
  return { px: L, labels };
}

/** The potted tree in the left corner: a crown, and a new branch at 1, 4, 8, 13, 19 and 26 agents done; blossoms from 30. */
function plant(L: Px[], base: number, shipped: number): void {
  const bark = "#6b4a32", dark = "#2f6e3b", mid = "#3a8247", lite = "#5fb06b", px = 6, tx = px + 12;
  const BRANCHES = [[tx, -40, tx + 1, -50, 3], [tx, -30, px + 1, -36, 2], [tx + 2, -33, px + 21, -39, 2], [tx, -42, px + 1, -50, 2],
    [tx + 2, -45, px + 22, -53, 2], [tx, -50, px + 5, -60, 2], [tx + 2, -52, px + 20, -63, 2]] as const;
  const grown = 1 + [1, 4, 8, 13, 19, 26].filter((n) => shipped >= n).length;
  L.push(r(tx, base - 40, 3, 22, bark), r(tx, base - 40, 1, 22, "#8a6444"), r(tx - 1, base - 22, 5, 4, bark));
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
    if (shipped >= 30) L.push(r(x + 2 + ((i * 5) % (w - 4)), y + 1 + (i % 2) * 3, 3, 3, "#f5c2e7", f(0.55, 1, 1600 + i * 170)));
  });
  L.push(r(px + 2, base - 18, 24, 18, "#8a5a3c"), r(px, base - 18, 28, 4, "#a06c48"), r(px + 4, base - 14, 20, 1, "#6f472f"));
}

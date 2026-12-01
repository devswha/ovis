/**
 * Every color of the Pixel office except the pets' (Pet.tsx, PetFace.tsx) and the plant's leaves, as an Ovis token or a
 * color-mix of tokens by role (`var(--bg-elevated)`, `color-mix(in oklab, var(--border-strong), var(--pole-dark) 40%)`).
 * The page resolves them where they are drawn, so any Ovis theme, light or dark, and Follow Omarchy recolor the room
 * live, with the original's steps of light and shade kept as shares of the two poles (`--pole-dark`, `--pole-light`).
 */
const mix = (from: string, to: string, share: number): string => `color-mix(in oklab, ${from}, ${to} ${share}%)`;
/** `color` at `share` percent opacity */
export const alpha = (color: string, share: number): string => `color-mix(in oklab, ${color} ${share}%, transparent)`;

const BG = "var(--bg)", PANEL = "var(--bg-panel)", RAISED = "var(--bg-elevated)", HOVER = "var(--bg-hover)";
const EDGE = "var(--border)", STRONG = "var(--border-strong)";
const TEXT = "var(--text)", DIM = "var(--text-dim)", BRIGHT = "var(--text-strong)";
const ACCENT = "var(--accent)", NOTICE = "var(--notice)";
const WORKING = "var(--status-working)", BLOCKED = "var(--status-blocked)", DONE = "var(--status-done)";
const FUNCTION = "var(--syntax-function)", KEYWORD = "var(--syntax-keyword)", STRING = "var(--syntax-string)", NUMBER = "var(--syntax-number)",
  TYPE = "var(--syntax-type)", VARIABLE = "var(--syntax-variable)", META = "var(--syntax-meta)";
const DARK = "var(--pole-dark)", LIGHT = "var(--pole-light)";

/** a prop's tone: the border color pulled `step` percent toward the dark pole (negative) or the light one (positive) */
const tone = (step: number): string => step < 0 ? mix(STRONG, DARK, -step) : step === 0 ? STRONG : mix(STRONG, LIGHT, step);
/** the gear's near-black, from the border so it keeps the theme's cast */
const deep = (share: number): string => mix(EDGE, DARK, share);

/** the back wall, the band, the skirting, the window frames and sills, the tiled floor */
export const ROOM = {
  wall: RAISED, band: mix(HOVER, LIGHT, 6), bandTop: mix(HOVER, LIGHT, 16), skirting: mix(PANEL, DARK, 35),
  frame: mix(BG, DARK, 55), sill: mix(STRONG, LIGHT, 30), floor: PANEL, tile: mix(PANEL, DARK, 14),
} as const;

/** the sky of each hour: the backgrounds tinted by the accent, darker at night and lighter by day */
export const SKY = {
  night: mix(mix(BG, ACCENT, 6), DARK, 45), dawn: mix(mix(HOVER, ACCENT, 30), LIGHT, 8),
  day: mix(mix(PANEL, ACCENT, 38), LIGHT, 22), dusk: mix(mix(HOVER, ACCENT, 26), DARK, 25),
} as const;
export const CITY = { night: mix(SKY.night, RAISED, 55), dawn: mix(SKY.dawn, DARK, 50), day: mix(SKY.day, DARK, 45), dusk: mix(SKY.dusk, DARK, 50) } as const;
export const POOL = { night: alpha(LIGHT, 3), dawn: alpha(NOTICE, 5), day: alpha(LIGHT, 7), dusk: alpha(ACCENT, 5) } as const;
export const BODY = { night: mix(NOTICE, BRIGHT, 45), dawn: ACCENT, day: NOTICE, dusk: ACCENT } as const;
export const WINDOW = { star: mix(NOTICE, BRIGHT, 55), light: NOTICE, halo: alpha(NOTICE, 13), glint: alpha(LIGHT, 5) } as const;

export const CLOCK = { rim: mix(DIM, LIGHT, 25), face: mix(LIGHT, HOVER, 20), hand: mix(BG, DARK, 60), center: BLOCKED } as const;
/** the NEED YOU sign and the badge that stands in for it */
export const SIGN = { frame: BLOCKED, face: mix(BG, BLOCKED, 22), count: BLOCKED, word: mix(BLOCKED, BRIGHT, 35), badgeInk: mix(BLOCKED, DARK, 80) } as const;
export const COOLER = { jug: mix(PANEL, WORKING, 60), jugLight: mix(WORKING, LIGHT, 50), body: tone(30), top: tone(50), tap: ACCENT, bubble: BRIGHT } as const;

/** the dark gear: the rack, the speaker, the tech desk's monitor and fittings */
export const GEAR = {
  ink: deep(88), deep: deep(72), body: tone(-55), unit: tone(-40), raised: tone(-20), rim: STRONG, glint: tone(25), bright: tone(45),
  screen: mix("var(--term-bg)", DARK, 12), screenLow: mix("var(--term-bg)", DARK, 22), titleBar: mix("var(--term-bg)", STRONG, 35), log: mix("var(--term-bg)", DARK, 35),
  logRule: tone(-30), glow: alpha(META, 4), pad: alpha(DARK, 40),
} as const;
/** the units' lights, by position (green mostly), and the code's colors */
export const LIGHTS = [KEYWORD, NOTICE, DONE, TYPE, META, BLOCKED] as const;
export const CODE = [KEYWORD, FUNCTION, STRING, NUMBER, VARIABLE, TYPE] as const;
export const LED = { warn: KEYWORD } as const;
export const DESKTOP = { top: tone(55), edge: tone(75), front: tone(25), paper: tone(50), line: tone(5), mug: mix(LIGHT, NOTICE, 18), coffee: mix(NOTICE, DARK, 70), steam: mix(DIM, LIGHT, 40), mouse: tone(35) } as const;
export const SCREEN = { ok: DONE, warn: NOTICE, error: BLOCKED, info: FUNCTION, text: TEXT, cursor: TEXT, dim: DIM, strip: alpha(LIGHT, 4), line: alpha(DONE, 13), type: TYPE } as const;
/** the tech desk's light strips */
export const STRIP = { a: TYPE, b: META, c: KEYWORD, d: TYPE, glow: alpha(TYPE, 10), screenGlow: alpha(FUNCTION, 5) } as const;

/** the plant: the leaves keep their own greens; the bark and the pot take the theme's warm colors */
export const PLANT = {
  bark: mix(NOTICE, DARK, 62), barkLight: mix(NOTICE, DARK, 45), pot: mix(KEYWORD, DARK, 45), potRim: mix(KEYWORD, DARK, 30), potShade: mix(KEYWORD, DARK, 60),
  dark: "rgb(47 110 59)", mid: "rgb(58 130 71)", light: "rgb(95 176 107)", blossom: KEYWORD,
} as const;

/** a desk's chair seen from behind, its cubicle panels and its steel desk (Desk.tsx) */
export const CHAIR = {
  outline: tone(-62), back: tone(-8), seat: tone(5), seatTop: tone(20), seam: tone(-18), stripe: tone(32), armShade: tone(-35), armTop: tone(25),
  stem: tone(-45), wheel: tone(-70), panel: tone(40), panelLit: tone(58), panelDark: tone(18),
} as const;
export const STEEL = { top: tone(22), light: tone(38), front: tone(-12), shade: tone(-28), mouse: tone(60), well: tone(-45) } as const;

/** the speech bubble over a pet while its reply is read aloud (Pet.tsx): a bright face in a near-black outline, so it
 * reads on a light wall and a dark one, the dots in the accent, darkened a little for a light accent on the bright face */
export const BUBBLE = { face: mix(LIGHT, RAISED, 6), outline: deep(85), dot: mix(ACCENT, DARK, 15) } as const;

/** shipped confetti, the nameplates and the board */
export const CONFETTI = [NOTICE, BLOCKED, DONE, FUNCTION, META, ACCENT, TYPE] as const;
export const PLATE = {
  selected: [ACCENT, "var(--primary-text)"], blocked: [BLOCKED, "var(--status-ink)"], plain: [alpha(BG, 80), TEXT],
} as const;
export const BOARD = {
  bezel: mix(BG, DARK, 40), face: mix(BG, DARK, 15), edge: mix(STRONG, NOTICE, 20), edgeNeeds: mix(BG, BLOCKED, 40), text: NOTICE, needs: BLOCKED,
  scan: alpha(DARK, 20), stud: mix(DIM, STRONG, 50),
} as const;

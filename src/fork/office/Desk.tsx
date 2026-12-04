import { Volume2 } from "lucide-react";
import { useT } from "../../lib/i18n.ts";
import { useSpeaking } from "../voice/speech.ts";
import { PET_CENTER, petWidth, type DeskPlan } from "./layout.ts";
import { CHAIR, CONFETTI, PLATE, STEEL } from "./palette.ts";
import { Pet, type Mood, type Species } from "./Pet.tsx";
import { useLoop } from "./loop.ts";
import { usePress, type PressActions } from "./press.ts";
import { TalkRing, useSpokeDone } from "./talk.tsx";

/** [x, y, w, h, color, corner radius, only the top corners rounded] */
type Shape = readonly [number, number, number, number, string, number?, boolean?];

function Shapes({ list }: { list: readonly Shape[] }) {
  return list.map(([x, y, w, h, fill, radius = 0, top = false], i) => radius === 0
    ? <rect key={i} x={x} y={y} width={w} height={h} fill={fill} />
    : <g key={i}><rect x={x} y={y} width={w} height={h} rx={radius} fill={fill} shapeRendering="geometricPrecision" />{top && <rect x={x} y={y + h / 2} width={w} height={h / 2} fill={fill} />}</g>);
}

/** main.js's seat: the chair seen from behind and the cubicle panels, drawn before the pet sits down */
function backShapes(P: number, petW: number, k: (v: number) => number): Shape[] {
  const ctr = PET_CENTER * petW, side = petW * 0.4, arm = P * 0.34, low = P * 0.84, line = Math.max(1, k(1));
  return [
    [ctr - side - line, -k(10) - line, petW * 0.8 + 2 * line, P * 0.9 + line, CHAIR.outline, 10, true], [ctr - k(13) - line, -k(15) - line, k(26) + 2 * line, k(9) + line, CHAIR.outline, 6, true],
    [ctr - k(13), -k(15), k(26), k(9), CHAIR.seatTop, 5, true], [ctr - side, -k(10), petW * 0.8, P * 0.9, CHAIR.back, 9, true],
    [ctr - side + k(5), -k(1), petW * 0.8 - k(10), P * 0.9 - k(12), CHAIR.seat, 6, true], [ctr - k(1), 0, k(2), P * 0.9 - k(13), CHAIR.seam],
    [ctr - side + k(7), -k(8), petW * 0.8 - k(14), k(3), CHAIR.stripe, 2],
    [ctr - side - k(7) - line, arm + k(2) - line, k(8) + 2 * line, k(16) + 2 * line, CHAIR.outline, 4], [ctr - side - k(7), arm + k(2), k(8), k(16), CHAIR.armShade, 3], [ctr - side - k(6), arm + k(3), k(6), k(3), CHAIR.armTop, 1],
    [ctr + side - k(1) - line, arm + k(2) - line, k(8) + 2 * line, k(16) + 2 * line, CHAIR.outline, 4], [ctr + side - k(1), arm + k(2), k(8), k(16), CHAIR.armShade, 3], [ctr + side, arm + k(3), k(6), k(3), CHAIR.armTop, 1],
    [ctr - k(2), low + k(8), k(4), k(10), CHAIR.stem], [ctr - k(15), low + k(18), k(30), k(4), CHAIR.stem],
    [ctr - k(17), low + k(22), k(5), k(4), CHAIR.wheel], [ctr + k(12), low + k(22), k(5), k(4), CHAIR.wheel],
    [-k(9), arm, k(5), P * 0.62, CHAIR.panel], [-k(9), arm, k(2), P * 0.62, CHAIR.panelLit], [petW + k(4), arm, k(5), P * 0.62, CHAIR.panel], [petW + k(7), arm, k(2), P * 0.62, CHAIR.panelDark],
  ];
}

/** the steel-grey desk in front of the pet, its front panel and a mouse on top (the MacBook is the pet's own) */
function frontShapes(P: number, petW: number, k: (v: number) => number): Shape[] {
  const ctr = PET_CENTER * petW, top = P * 0.84;
  return [
    [-k(6), top, petW + k(12), k(9), STEEL.top], [-k(6), top, petW + k(12), k(3), STEEL.light], [-k(6), top + k(9), petW + k(12), k(3), STEEL.front],
    [-k(3), top + k(12), petW + k(6), k(10), STEEL.shade], [ctr - k(8), top + k(15), k(16), k(3), STEEL.well], [petW - k(6), top - k(4), k(7), k(4), STEEL.mouse, 2],
  ];
}

// shipped: pixel confetti rains over the desk, [x as a share of the pet's width, period]; its colors are palette.ts's CONFETTI
const DROPS = [[0.1, 900], [0.22, 1300], [0.34, 1000], [0.46, 1500], [0.58, 1100], [0.7, 1400], [0.82, 950]] as const;
// the branch's pixel glyph, in the branch line's color (office.css)
const BRANCH_MARK: Shape[] = [[0, 0, 2, 2, "currentColor"], [0, 8, 2, 2, "currentColor"], [5, 2, 2, 2, "currentColor"], [0, 2, 1, 6, "currentColor"], [1, 4, 5, 1, "currentColor"]];

export interface Intern { key: string; species: Species; mood: Mood; label: string; selected: boolean; onSelect(): void; onMenu: PressActions["onMenu"]; listening?: boolean; heard?: string | null }

export interface DeskProps {
  plan: DeskPlan;
  at: readonly [number, number];
  species: Species;
  mood: Mood;
  done: boolean;
  plate: keyof typeof PLATE;
  name: string;
  branch: string | null;
  /** it reads its replies aloud by itself (voice/speakReplies.tsx): a speaker on its nameplate */
  speaks?: boolean;
  /** a reply it reads by itself plays now: a speech bubble over its pet's head */
  speaking?: boolean;
  /** talk mode (talk.tsx) listens to it now: a ring pulses around its pet */
  listening?: boolean;
  /** talk mode's words last sent to it, one line under its desk */
  heard?: string | null;
  interns: readonly Intern[];
  online: boolean;
  selected: boolean;
  label: string;
  tooltip: string;
  /** the desk's PC, pane and state, for tests and the browser */
  data: { machine: string; pane: string; state?: string };
  onSelect(): void;
  /** its menu, and its drag across the floor */
  press: PressActions;
  /** following the pointer, off the grid */
  dragging: boolean;
}

/** main.js's desk at one cell of the grid: the chair, the cubicle, the pet typing faster with each intern, its nameplate */
export function OfficeDesk({ plan, at, species, mood, done, plate, name, branch, speaks = false, speaking = false, listening = false, heard = null, interns, online, selected, label, tooltip, data, onSelect, press, dragging }: DeskProps) {
  const seat = usePress(press);
  const { scale, pet: P, petW, plateW } = plan;
  const k = (v: number): number => Math.round(v * scale);
  const seatH = P + k(28);
  const ih = Math.max(12, Math.round(P * 0.38)), iw = petWidth(ih), step = Math.round(iw * 0.62), internTop = P * 0.84 + k(22) - ih;
  // three interns at the front, the one you are on among them; +N opens the next one it hides
  const on = interns.findIndex((intern) => intern.selected), start = on >= 3 ? on - 2 : 0;
  const shown = interns.slice(start, start + 3), hidden = interns.filter((intern) => !shown.includes(intern)), next = interns[(start + 3) % interns.length];
  const [plateBg, plateInk] = PLATE[plate];
  return <li className={`fork-office-desk${dragging ? " is-dragging" : ""}${seat.lifted ? " is-lifted" : ""}${speaking ? " is-speaking" : ""}`} data-machine={data.machine} data-pane={data.pane} data-state={data.state} style={{ left: at[0], top: at[1], width: petW }}>
    <button ref={seat.ref} type="button" className="fork-office-seat" disabled={!online} aria-current={selected ? "true" : undefined} aria-label={label} title={tooltip} onClick={onSelect} {...seat.handlers}>
      <span className="fork-office-cubicle" aria-hidden="true" style={{ width: petW, height: seatH }}>
        <svg width={petW} height={seatH} viewBox={`0 0 ${petW} ${seatH}`} shapeRendering="crispEdges" focusable="false"><Shapes list={backShapes(P, petW, k)} /></svg>
        {listening && <TalkRing />}
        <Pet species={species} mood={mood} height={P} pace={1 + Math.min(1, 0.25 * interns.length)} speaking={speaking} />
        {done && DROPS.map(([x, ms], j) => <Confetti key={j} left={petW * x} color={CONFETTI[j]!} from={-22 - (j % 3) * 6} to={P * 0.55} ms={ms} />)}
        <svg width={petW} height={seatH} viewBox={`0 0 ${petW} ${seatH}`} shapeRendering="crispEdges" focusable="false"><Shapes list={frontShapes(P, petW, k)} /></svg>
      </span>
      <span className="fork-office-name" style={{ maxWidth: plateW, background: plateBg, color: plateInk }}>{speaks && <Volume2 className="fork-office-speaks" aria-hidden="true" />}{name}</span>
      {branch !== null && <span className="fork-office-branch" style={{ maxWidth: plateW }}>
        <svg width={8} height={10} viewBox="0 0 8 10" shapeRendering="crispEdges" aria-hidden="true" focusable="false"><Shapes list={BRANCH_MARK} /></svg>
        <span>{branch}</span>
      </span>}
      {heard !== null && <span className="fork-office-heard" style={{ maxWidth: plateW }}>{heard}</span>}
    </button>
    {shown.map((intern, j) => <InternSeat key={intern.key} intern={intern} online={online} height={ih} left={k(2) + j * step} top={internTop} />)}
    {hidden.length > 0 && next !== undefined && <button type="button" className="fork-office-more" disabled={!online} aria-label={hidden.map((intern) => intern.label).join(", ")}
      title={hidden.map((intern) => intern.label).join("\n")} onClick={next.onSelect}
      style={{ left: k(2) + shown.length * step + Math.round(iw * 0.45), top: internTop + Math.round(ih * 0.3), fontSize: Math.max(8, k(9)), background: PLATE.plain[0], color: PLATE.plain[1] }}>+{hidden.length}</button>}
  </li>;
}

/** a sub-agent at the front of its agent's desk: a tap opens it, a right click or a held finger its own menu */
function InternSeat({ intern, online, height, left, top }: { intern: Intern; online: boolean; height: number; left: number; top: number }) {
  const press = usePress({ onMenu: intern.onMenu });
  const t = useT(), speaking = useSpeaking(intern.key), spoke = useSpokeDone(intern.key, intern.mood === "happy"), label = intern.listening === true ? `${intern.label} · ${t("Listening")}` : speaking ? `${intern.label} · ${t("Speaking")}` : intern.label;
  return <button ref={press.ref} type="button" className={`fork-office-intern${press.lifted ? " is-lifted" : ""}${speaking ? " is-speaking" : ""}`} data-key={intern.key} disabled={!online} aria-current={intern.selected ? "true" : undefined}
    aria-label={label} title={label} style={{ left, top }} onClick={intern.onSelect} {...press.handlers}>
    {intern.listening === true && <TalkRing />}
    <Pet species={intern.species} mood={spoke ? "content" : intern.mood} height={height} speaking={speaking} />
    {intern.heard != null && <span className="fork-office-heard">{intern.heard}</span>}
  </button>;
}

/** a scrap of shipped confetti, falling over and over in steps (loop.ts) */
function Confetti({ left, color, from, to, ms }: { left: number; color: string; from: number; to: number; ms: number }) {
  const ref = useLoop<HTMLElement>({ keyframes: [{ transform: `translateY(${from}px)` }, { transform: `translateY(${to}px)` }], duration: ms, easing: "steps(8)" });
  return <i ref={ref} className="fork-office-confetti" style={{ left, background: color }} />;
}

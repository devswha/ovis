import type { CSSProperties } from "react";

import { PET_CENTER, petWidth, type DeskPlan } from "./layout.ts";
import { Pet, type Mood, type Species } from "./Pet.tsx";

/** [x, y, w, h, color, corner radius, only the top corners rounded] */
type Shape = readonly [number, number, number, number, string, number?, boolean?];

function Shapes({ list }: { list: readonly Shape[] }) {
  return list.map(([x, y, w, h, fill, radius = 0, top = false], i) => radius === 0
    ? <rect key={i} x={x} y={y} width={w} height={h} fill={fill} />
    : <g key={i}><rect x={x} y={y} width={w} height={h} rx={radius} fill={fill} />{top && <rect x={x} y={y + h / 2} width={w} height={h / 2} fill={fill} />}</g>);
}

/** main.js's seat: the chair seen from behind and the cubicle panels, drawn before the pet sits down */
function backShapes(P: number, petW: number, k: (v: number) => number): Shape[] {
  const ctr = PET_CENTER * petW, side = petW * 0.4, arm = P * 0.34, low = P * 0.84;
  return [
    [ctr - side - k(2), -k(12), petW * 0.8 + k(4), P * 0.9 + k(2), "#1c1e2c", 11, true], [ctr - k(15), -k(17), k(30), k(11), "#1c1e2c", 6, true],
    [ctr - k(13), -k(15), k(26), k(9), "#4d5273", 5, true], [ctr - side, -k(10), petW * 0.8, P * 0.9, "#3c4054", 9, true],
    [ctr - side + k(5), -k(1), petW * 0.8 - k(10), P * 0.9 - k(12), "#474c66", 6, true], [ctr - k(1), 0, k(2), P * 0.9 - k(13), "#363a4f"],
    [ctr - side + k(7), -k(8), petW * 0.8 - k(14), k(3), "#60668a", 2],
    [ctr - side - k(9), arm, k(11), k(19), "#1c1e2c", 4], [ctr - side - k(7), arm + k(2), k(8), k(16), "#32364b", 3], [ctr - side - k(6), arm + k(3), k(6), k(3), "#585e82", 1],
    [ctr + side - k(2), arm, k(11), k(19), "#1c1e2c", 4], [ctr + side - k(1), arm + k(2), k(8), k(16), "#32364b", 3], [ctr + side, arm + k(3), k(6), k(3), "#585e82", 1],
    [ctr - k(2), low + k(8), k(4), k(10), "#2b2f45"], [ctr - k(15), low + k(18), k(30), k(4), "#2b2f45"],
    [ctr - k(17), low + k(22), k(5), k(4), "#14172a"], [ctr + k(12), low + k(22), k(5), k(4), "#14172a"],
    [-k(9), arm, k(5), P * 0.62, "#8b92b4"], [-k(9), arm, k(2), P * 0.62, "#aab1d2"], [petW + k(4), arm, k(5), P * 0.62, "#8b92b4"], [petW + k(7), arm, k(2), P * 0.62, "#6f7698"],
  ];
}

/** the steel-grey desk in front of the pet, its front panel and a mouse on top (the MacBook is the pet's own) */
function frontShapes(P: number, petW: number, k: (v: number) => number): Shape[] {
  const ctr = PET_CENTER * petW, top = P * 0.84;
  return [
    [-k(6), top, petW + k(12), k(9), "#646a8c"], [-k(6), top, petW + k(12), k(3), "#7a81a6"], [-k(6), top + k(9), petW + k(12), k(3), "#454a68"],
    [-k(3), top + k(12), petW + k(6), k(10), "#3b3f5a"], [ctr - k(8), top + k(15), k(16), k(3), "#262a40"], [petW - k(6), top - k(4), k(7), k(4), "#c9cee6", 2],
  ];
}

// shipped: pixel confetti rains over the desk, [color, x as a share of the pet's width, period]
const CONFETTI = [["#f9e2af", 0.1, 900], ["#f38ba8", 0.22, 1300], ["#a6e3a1", 0.34, 1000], ["#89b4fa", 0.46, 1500], ["#cba6f7", 0.58, 1100], ["#fab387", 0.7, 1400], ["#94e2d5", 0.82, 950]] as const;
// the nameplate: yellow for the agent you are on, pink while it needs you, else dark glass
const PLATE = { selected: ["#f9e2af", "#2a1a14"], blocked: ["#f38ba8", "#ffffff"], plain: ["#0f111acc", "#ffffff"] } as const;
// the branch's pixel glyph, in the branch line's color (office.css)
const BRANCH_MARK: Shape[] = [[0, 0, 2, 2, "currentColor"], [0, 8, 2, 2, "currentColor"], [5, 2, 2, 2, "currentColor"], [0, 2, 1, 6, "currentColor"], [1, 4, 5, 1, "currentColor"]];

export interface Intern { key: string; species: Species; mood: Mood; label: string; selected: boolean; onSelect(): void }

export interface DeskProps {
  plan: DeskPlan;
  at: readonly [number, number];
  species: Species;
  mood: Mood;
  done: boolean;
  plate: keyof typeof PLATE;
  name: string;
  branch: string | null;
  interns: readonly Intern[];
  online: boolean;
  selected: boolean;
  label: string;
  tooltip: string;
  /** the desk's PC, pane and state, for tests and the browser */
  data: { machine: string; pane: string; state?: string };
  onSelect(): void;
}

/** main.js's desk at one cell of the grid: the chair, the cubicle, the pet typing faster with each intern, its nameplate */
export function OfficeDesk({ plan, at, species, mood, done, plate, name, branch, interns, online, selected, label, tooltip, data, onSelect }: DeskProps) {
  const { scale, pet: P, petW, cellW } = plan;
  const k = (v: number): number => Math.round(v * scale);
  const seatH = P + k(28), plateW = Math.max(petW + 22, cellW - 4);
  const ih = Math.max(12, Math.round(P * 0.38)), iw = petWidth(ih), step = Math.round(iw * 0.62), internTop = P * 0.84 + k(22) - ih;
  // three interns at the front, the one you are on among them; +N opens the next one it hides
  const on = interns.findIndex((intern) => intern.selected), start = on >= 3 ? on - 2 : 0;
  const shown = interns.slice(start, start + 3), hidden = interns.filter((intern) => !shown.includes(intern)), next = interns[(start + 3) % interns.length];
  const [plateBg, plateInk] = PLATE[plate];
  return <li className="fork-office-desk" data-machine={data.machine} data-pane={data.pane} data-state={data.state} style={{ left: at[0], top: at[1], width: petW }}>
    <button type="button" className="fork-office-seat" disabled={!online} aria-current={selected ? "true" : undefined} aria-label={label} title={tooltip} onClick={onSelect}>
      <span className="fork-office-cubicle" aria-hidden="true" style={{ width: petW, height: seatH }}>
        <svg width={petW} height={seatH} viewBox={`0 0 ${petW} ${seatH}`} shapeRendering="crispEdges" focusable="false"><Shapes list={backShapes(P, petW, k)} /></svg>
        <Pet species={species} mood={mood} height={P} pace={1 + Math.min(1, 0.25 * interns.length)} />
        {done && CONFETTI.map(([color, x, ms], j) => <i key={j} className="fork-office-confetti"
          style={{ left: petW * x, background: color, "--office-from": `${-22 - (j % 3) * 6}px`, "--office-to": `${P * 0.55}px`, "--office-period": `${ms}ms` } as CSSProperties} />)}
        <svg width={petW} height={seatH} viewBox={`0 0 ${petW} ${seatH}`} shapeRendering="crispEdges" focusable="false"><Shapes list={frontShapes(P, petW, k)} /></svg>
      </span>
      <span className="fork-office-name" style={{ maxWidth: plateW, background: plateBg, color: plateInk }}>{name}</span>
      {branch !== null && <span className="fork-office-branch" style={{ maxWidth: plateW }}>
        <svg width={8} height={10} viewBox="0 0 8 10" shapeRendering="crispEdges" aria-hidden="true" focusable="false"><Shapes list={BRANCH_MARK} /></svg>
        <span>{branch}</span>
      </span>}
    </button>
    {shown.map((intern, j) => <button type="button" key={intern.key} className="fork-office-intern" disabled={!online} aria-current={intern.selected ? "true" : undefined}
      aria-label={intern.label} title={intern.label} style={{ left: k(2) + j * step, top: internTop }} onClick={intern.onSelect}>
      <Pet species={intern.species} mood={intern.mood} height={ih} />
    </button>)}
    {hidden.length > 0 && next !== undefined && <button type="button" className="fork-office-more" disabled={!online} aria-label={hidden.map((intern) => intern.label).join(", ")}
      title={hidden.map((intern) => intern.label).join("\n")} onClick={next.onSelect}
      style={{ left: k(2) + shown.length * step + Math.round(iw * 0.45), top: internTop + Math.round(ih * 0.3), fontSize: Math.max(8, k(9)), background: "#0f111acc", color: "#cdd6f4" }}>+{hidden.length}</button>}
  </li>;
}

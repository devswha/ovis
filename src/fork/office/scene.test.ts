import { describe, expect, it } from "bun:test";

import { ROOM } from "./palette.ts";
import { scene, sceneLayout, type Box } from "./scene.ts";

describe("the pixel office's room", () => {
  it("runs its floor out to the card's own border, with no dark strip along its sides or foot", () => {
    const [W, H, room] = [460, 340, 200];
    const { px } = scene(W, H, { now: new Date(2026, 10, 30, 3), needYou: 0, load: 1, shipped: 0, room, needYouWord: "NEED YOU" });
    const { yH } = sceneLayout(W, H, room);
    /** the color drawn last at a point, as the svg paints it */
    const at = (x: number, y: number): string | undefined => px.filter((p) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h).at(-1)?.c;
    const edges = [
      ...[yH + 30, H - 40].flatMap((y) => [at(3, y), at(W - 2, y)]),
      ...[40, 200, 400].map((x) => at(x, H - 2)),
    ];
    expect(edges.filter((c) => c !== ROOM.floor && c !== ROOM.tile)).toEqual([]);
  });

  /** whether the board, with its bezel and studs, meets the water cooler or the rack, and whether it ends above the baseboard */
  const clash = (L: ReturnType<typeof sceneLayout>, B: Box): boolean[] => {
    const cooler = { x: L.cw, y: L.base - 54, w: 20, h: 54 }, rack = { x: L.rackX - 6, y: 0, w: L.rackW + 6, h: L.base };
    const meets = (b: Box): boolean => B.x - 2 < b.x + b.w && b.x < B.x + B.w + 2 && B.y - 5 < b.y + b.h && b.y < B.y + B.h + 2;
    return [meets(cooler), meets(rack), B.y + B.h + 2 > L.base];
  };

  // a Xiaomi Fold's drawer, 300px wide: its office is shorter than the sidebar's default, so its wall is too
  it.each([440, 480, 512])("keeps the board between the plant and the water cooler on a %ipx wall, clear of the cooler and the rack", (room) => {
    const L = sceneLayout(300, room, room);
    expect(L.board).toEqual(L.boardSpot);
    expect(clash(L, L.boardSpot)).toEqual([false, false, false]);
  });

  it("puts the board an office needs on a wall too narrow for it short of the water cooler, never over it or the rack", () => {
    const L = sceneLayout(200, 480, 480);
    expect(L.board).toBeNull();
    expect(clash(L, L.boardSpot)).toEqual([false, false, false]);
  });
});

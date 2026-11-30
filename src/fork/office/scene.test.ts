import { describe, expect, it } from "bun:test";

import { ROOM } from "./palette.ts";
import { scene, sceneLayout } from "./scene.ts";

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
});

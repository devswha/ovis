import { describe, expect, it } from "bun:test";

import { deskPlan, dropRows, dropSpot, seatDesks, type Seat } from "./layout.ts";

// a two-column sidebar at Pixel HQ's scale: whole cells 134px apart, so half a cell is 67px across and half a row down
const W = 268;
const plan = deskPlan(W, 4, true);
const where = (seats: Record<string, Seat>, keys = Object.keys(seats)): [number, number][] => {
  const spots = seatDesks(keys, plan, W, seats);
  return keys.map((key) => plan.at(spots.get(key)!));
};
/** whether two desks' footprints, a whole cell across and a whole row down, meet */
const meet = ([ax, ay]: readonly number[], [bx, by]: readonly number[]): boolean => Math.abs(ax! - bx!) < W / plan.cols - 1 && Math.abs(ay! - by!) < plan.cellH - 1;
const half = Math.round(plan.cellH / 2);

describe("the office's desks on half steps", () => {
  it("lays out two columns at Pixel HQ's scale", () => {
    expect([plan.scale, plan.cols, plan.petW, plan.cellH]).toEqual([1, 2, 71, 115]);
  });

  it("keeps Pixel HQ's scale for a desk put half a row under the last whole row the office shows, shrinking for a whole one", () => {
    expect([plan.rows, deskPlan(W, 4, true, 640, 3.5).scale]).toEqual([3, 1]);
    expect(deskPlan(W, 4, true, 640, 4).scale).toBeLessThan(1);
  });

  it("puts a desk half a cell over and half a row down, on whole pixels", () => {
    expect(where({ a: [0.5, 0.5] })).toEqual([[99, plan.top + half]]);
    expect(where({ a: [0.5, 1] })).toEqual([[99, plan.top + plan.cellH]]);
  });

  it("never lets a desk overlap another's footprint, however close they were put", () => {
    const at = where({ a: [0.25, 0], b: [0.5, 0], c: [0.5, 0.5], d: [0.75, 0], e: [0.25, 0] });
    for (const [i, one] of at.entries()) for (const other of at.slice(i + 1)) expect(meet(one, other)).toBe(false);
    for (const [x, y] of at) expect([Number.isInteger(x), Number.isInteger(y)]).toEqual([true, true]);
  });

  it("lands the seats saved on the old whole-cell grid where they stood, an odd one on its nearest half step", () => {
    // what seatAt saved for whole cells 3, 0 and 1: the desk's middle as a share of the width, a whole row
    expect(where({ a: [0.75, 1], b: [0.25, 0], c: [0.75, 0] })).toEqual([[166, plan.top + plan.cellH], [32, plan.top], [166, plan.top]]);
    expect(where({ a: [0.3, 0.2] })).toEqual([[32, plan.top]]);
    // a seat another desk already holds: the free half step nearest it, right under it
    expect(where({ a: [0.25, 0], b: [0.25, 0] })).toEqual([[32, plan.top], [32, plan.top + plan.cellH]]);
  });

  it("fills desks without a seat into whole cells left to right, top to bottom, in their order, around the ones put by hand", () => {
    expect(where({}, ["a", "b", "c", "d"])).toEqual([[32, plan.top], [166, plan.top], [32, plan.top + plan.cellH], [166, plan.top + plan.cellH]]);
    expect(where({ m: [0.5, 0] }, ["a", "m", "b", "c"]))
      .toEqual([[32, plan.top + plan.cellH], [99, plan.top], [166, plan.top + plan.cellH], [32, plan.top + 2 * plan.cellH]]);
  });
});

describe("dropping a dragged desk", () => {
  const spots = plan.spots(plan.rows);
  const others = seatDesks(["a", "b"], plan, W, { a: [0.25, 0], b: [0.75, 1] });
  const from = seatDesks(["h", "a", "b"], plan, W, { a: [0.25, 0], b: [0.75, 1] }).get("h")!;

  it.each([[99, 2 * plan.cellH], [32, plan.cellH + half]])("lands on a free half step, %i across and %i down", (x, y) => {
    const { spot, swap } = dropSpot(plan, [x, plan.top + y], others, from, spots);
    expect([plan.at(spot), swap]).toEqual([[x, plan.top + y], undefined]);
  });

  it("swaps with the desk whose spot it was let go on", () => {
    expect(dropSpot(plan, [30, plan.top + 3], others, from, spots)).toEqual({ spot: others.get("a")!, swap: "a" });
  });

  it("takes the free spot nearest where it was let go when that half step meets a desk", () => {
    // half a cell over and half a row down from a, where both a and b stand partly: right under a
    const { spot, swap } = dropSpot(plan, [70, plan.top + 40], others, from, spots);
    expect(swap).toBeUndefined();
    for (const k of others.values()) expect(meet(plan.at(spot), plan.at(k))).toBe(false);
    expect(plan.at(spot)).toEqual([32, plan.top + plan.cellH]);
  });

  // 400px of room: under a desk at row 1.5, row 2 still shows once the desks shrink, row 2.5 does not
  it.each([[1.5, 3], [1, 3], [0, 2]])("reaches as far under the lowest desk, at row %d, as the desks can shrink to show: %d rows", (lastRow, rows) => {
    expect(dropRows(W, 4, 400, 0, lastRow)).toBe(rows);
  });
});

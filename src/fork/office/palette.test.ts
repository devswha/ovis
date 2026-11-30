import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import * as palette from "./palette.ts";

const dir = import.meta.dir;
const css = readFileSync(join(dir, "../../styles.css"), "utf8");
// the only colors the office keeps of its own: the pets' (and the plant's leaves, which palette.ts holds as rgb())
const PETS = new Set(["Pet.tsx", "PetFace.tsx"]);

/** every string in palette.ts's exports, however nested */
function colors(value: unknown): string[] {
  return typeof value === "string" ? [value] : typeof value === "object" && value !== null ? Object.values(value).flatMap(colors) : [];
}

describe("the pixel office's colors", () => {
  it("draws no hex color outside the pets", () => {
    const offenders = readdirSync(dir).filter((file) => /\.(tsx?|css)$/.test(file) && !PETS.has(file) && !file.endsWith(".test.ts") && !file.endsWith(".test.tsx"))
      .filter((file) => /#[0-9a-f]{3,8}\b/i.test(readFileSync(join(dir, file), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")));
    expect(offenders).toEqual([]);
  });

  it("takes every other color from Ovis tokens, or a color-mix of them", () => {
    const found = Object.values(palette).flatMap(colors).filter((color) => !color.startsWith("rgb("));
    expect(found.length).toBeGreaterThan(60);
    const names = new Set(found.flatMap((color) => [...color.matchAll(/var\((--[\w-]+)\)/g)].map(([, name]) => name!)));
    // every token the room reads is declared in styles.css (the theme roles Follow Omarchy sets, and the two poles)
    for (const name of names) expect(css.includes(`  ${name}:`)).toBe(true);
    for (const color of found) {
      // a token, a mix of tokens in oklab, or the same at an opacity
      const bare = color.replace(/var\(--[\w-]+\)/g, "T").replace(/color-mix\(in oklab, /g, "(").replace(/ \d+%/g, "").replace(/transparent/g, "T");
      expect(bare).toMatch(/^[T(),\s]+$/);
    }
    for (const token of ["--pole-dark", "--pole-light", "--term-bg", "--syntax-function", "--status-ink", "--notice"]) expect(names.has(token)).toBe(true);
  });

  it("keeps the plant's leaves green, the only literal colors of its own", () => {
    expect(Object.values(palette.PLANT).filter((color) => color.startsWith("rgb("))).toHaveLength(3);
  });
});

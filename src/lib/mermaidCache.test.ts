import { expect, it } from "bun:test";
import { drawnMermaid, keepMermaid } from "./mermaidCache.ts";

it("keeps a diagram by theme and lets the one shown longest ago go past 64", () => {
  keepMermaid("graph A", true, "<svg>dark A</svg>", "q");
  keepMermaid("graph A", false, "<svg>light A</svg>", "q");
  for (let index = 0; index < 62; index += 1) keepMermaid(`graph ${index}`, true, "<svg/>", "z");
  expect(drawnMermaid("graph A", true)).toStartWith("<svg>dark A");
  keepMermaid("graph 62", true, "<svg/>", "z");
  expect(drawnMermaid("graph A", false)).toBeNull();
  expect(drawnMermaid("graph A", true)).toStartWith("<svg>dark A");
  expect(drawnMermaid("graph 0", true)).toBe("<svg/>");
});

it("gives every copy ids of its own", () => {
  const svg = '<svg id="mermaid-diagram-3"><style>#mermaid-diagram-3 .edge{}</style><path marker-end="url(#mermaid-diagram-3_pointEnd)"/></svg>';
  keepMermaid("graph ids", true, svg, "mermaid-diagram-3");
  const first = drawnMermaid("graph ids", true)!;
  const second = drawnMermaid("graph ids", true)!;
  const own = (copy: string) => copy.match(/id="([^"]+)"/)![1]!;
  expect(own(first)).not.toBe(own(second));
  for (const copy of [first, second]) {
    expect(copy).toBe(svg.replaceAll("mermaid-diagram-3", own(copy)));
  }
});

it("keeps 4 MiB of markup at most", () => {
  const big = "x".repeat(3 * 1024 * 1024);
  keepMermaid("too big", true, "x".repeat(4 * 1024 * 1024), "id");
  expect(drawnMermaid("too big", true)).toBeNull();
  keepMermaid("first", true, big, "id");
  keepMermaid("second", true, big, "id");
  expect(drawnMermaid("first", true)).toBeNull();
  expect(drawnMermaid("second", true)).toBe(big);
});

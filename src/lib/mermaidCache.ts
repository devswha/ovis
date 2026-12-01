/**
 * Diagrams Mermaid drew, by theme and source, so one the chat list mounts again (scrolled back to)
 * is drawn at once at its own height instead of as code for as long as a new render takes. Kept
 * apart from lib/mermaid.ts, which loads Mermaid itself. Capped by count and by size: the diagram
 * drawn or shown longest ago goes first.
 */
const MAX_DIAGRAMS = 64;
const MAX_CHARS = 4 * 1024 * 1024;

type Drawn = { svg: string; id: string };
const drawn = new Map<string, Drawn>();
let chars = 0;
let copies = 0;

const keyOf = (source: string, dark: boolean): string => `${dark ? "dark" : "light"}\n${source}`;

/**
 * Each copy gets ids of its own: its arrowheads point at its markers by id, and a copy in a hidden
 * pane earlier in the page would otherwise lend the shown one its hidden markers.
 */
export function drawnMermaid(source: string, dark: boolean): string | null {
  const key = keyOf(source, dark);
  const entry = drawn.get(key);
  if (entry === undefined) return null;
  drawn.delete(key);
  drawn.set(key, entry);
  return entry.svg.replaceAll(entry.id, `${entry.id}-${++copies}`);
}

export function keepMermaid(source: string, dark: boolean, svg: string, id: string): void {
  const key = keyOf(source, dark);
  if (key.length + svg.length > MAX_CHARS) return;
  const before = drawn.get(key);
  if (before !== undefined) {
    drawn.delete(key);
    chars -= key.length + before.svg.length;
  }
  drawn.set(key, { svg, id });
  chars += key.length + svg.length;
  for (const [oldest, entry] of drawn) {
    if (drawn.size <= MAX_DIAGRAMS && chars <= MAX_CHARS) break;
    drawn.delete(oldest);
    chars -= oldest.length + entry.svg.length;
  }
}

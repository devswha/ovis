import mermaid from "mermaid";
import { keepMermaid } from "./mermaidCache.ts";

let theme: "dark" | "default" | null = null;
let serial = 0;

export async function renderMermaid(source: string, dark: boolean): Promise<string> {
  const wanted = dark ? "dark" : "default";
  if (theme !== wanted) {
    // "strict" keeps Mermaid's own sanitizer on: no click handlers, no raw HTML in labels
    mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: wanted });
    theme = wanted;
  }
  const id = `mermaid-diagram-${serial++}`;
  try {
    const { svg } = await mermaid.render(id, source);
    // Mermaid caps the svg at its natural width inline; the stylesheet sizes it instead (inline and zoomed)
    const markup = svg.replace(/^(<svg[^>]*?)\sstyle="[^"]*"/, "$1");
    keepMermaid(source, dark, markup, id);
    return markup;
  } finally {
    // a failed render can leave its error graphic appended to <body>
    document.getElementById(`d${id}`)?.remove();
  }
}

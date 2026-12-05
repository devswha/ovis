/**
 * Splits streaming Markdown at safe top-level block boundaries so settled prefix blocks can be
 * memoized with `parseCachedMarkdown` while only the trailing active block re-parses via
 * `healStreamingMarkdown`.
 *
 * Returns `null` when splitting could change document semantics (reference link definitions,
 * footnote definitions, or raw HTML comments spanning blank lines), signaling callers to fall
 * back to a single-document parse.
 */

const RE_REF_DEF = /^\s*\[[^\]]+\]:(?:\s|$)/;
const RE_FOOTNOTE_DEF = /^\s*\[\^[^\]]+\]:/;
const RE_FENCE_OPEN = /^(\s*)(`{3,}|~{3,})(.*)$/;
const RE_LIST_ITEM = /^(\s*)([-*]|\d+\.)\s+/;
const RE_INDENTED_CONTINUATION = /^(?:  |\t)/;
const RE_QUOTE_LINE = /^\s*>/;

interface OpenFence {
  readonly char: "`" | "~";
  readonly len: number;
  readonly indented: boolean;
}

interface ListState {
  readonly indent: number;
  readonly ordered: boolean;
}

function visualIndent(line: string): number {
  let cols = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === " ") cols += 1;
    else if (ch === "\t") cols += 4;
    else break;
  }
  return cols;
}

function tryOpenFence(line: string, inList: boolean): OpenFence | null {
  const match = RE_FENCE_OPEN.exec(line);
  if (match === null) return null;
  const indent = match[1]!;
  const marker = match[2]!;
  const rest = match[3]!;
  const isTopLevelIndent = !indent.includes("\t") && indent.length <= 3;
  if (!isTopLevelIndent && !inList) return null;
  const char = marker[0] as "`" | "~";
  // CommonMark: backtick fence info strings may not contain backticks (avoids inline ```code```).
  if (char === "`" && rest.includes("`")) return null;
  return { char, len: marker.length, indented: !isTopLevelIndent };
}

function isClosingFence(line: string, fence: OpenFence): boolean {
  const indentMatch = /^( *)/.exec(line);
  const indent = indentMatch?.[1]?.length ?? 0;
  if (!fence.indented && (indent > 3 || line.startsWith("\t"))) return false;
  const trimmed = line.trimStart();
  if (!trimmed.startsWith(fence.char)) return false;
  let count = 0;
  while (trimmed[count] === fence.char) count += 1;
  if (count < fence.len) return false;
  return /^[ \t]*$/.test(trimmed.slice(count));
}

function updateHtmlCommentState(line: string, inComment: boolean): boolean {
  let pos = 0;
  let open = inComment;
  while (pos < line.length) {
    if (open) {
      const closeAt = line.indexOf("-->", pos);
      if (closeAt === -1) return true;
      open = false;
      pos = closeAt + 3;
    } else {
      const ch = line[pos];
      if (ch === "`") {
        let ticks = 1;
        while (line[pos + ticks] === "`") ticks += 1;
        const closer = "`".repeat(ticks);
        const end = line.indexOf(closer, pos + ticks);
        pos = end !== -1 ? end + ticks : pos + ticks;
        continue;
      }
      if (ch === "<" && line.startsWith("<!--", pos)) {
        open = true;
        pos += 4;
        continue;
      }
      pos += 1;
    }
  }
  return open;
}

function shouldContinueAcrossBlankLine(
  nextLine: string,
  lastNonBlankLine: string,
  listState: ListState | null,
): boolean {
  if (RE_INDENTED_CONTINUATION.test(nextLine)) return true;
  if (RE_QUOTE_LINE.test(lastNonBlankLine) && RE_QUOTE_LINE.test(nextLine)) return true;
  if (listState !== null) {
    const nextList = RE_LIST_ITEM.exec(nextLine);
    if (nextList !== null) {
      const nextIndent = visualIndent(nextList[1]!);
      const nextOrdered = /\d/.test(nextList[2]!);
      if (nextIndent === listState.indent && nextOrdered === listState.ordered) return true;
      if (nextIndent >= listState.indent + 2) return true;
    }
  }
  return false;
}

export function splitStreamingMarkdownBlocks(source: string): string[] | null {
  if (source === "") return [];
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: string[] = [];
  let currentLines: string[] = [];
  let lastNonBlankLine = "";
  let fence: OpenFence | null = null;
  let inHtmlComment = false;
  let listState: ListState | null = null;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;

    if (fence !== null) {
      currentLines.push(line);
      if (line.trim() !== "") lastNonBlankLine = line;
      if (isClosingFence(line, fence)) fence = null;
      i += 1;
      continue;
    }

    if (line.trim() === "") {
      if (inHtmlComment) return null;
      if (currentLines.length === 0) {
        i += 1;
        continue;
      }
      let next = i + 1;
      while (next < lines.length && lines[next]!.trim() === "") next += 1;
      if (next >= lines.length) break;
      const nextLine = lines[next]!;
      if (shouldContinueAcrossBlankLine(nextLine, lastNonBlankLine, listState)) {
        for (let k = i; k < next; k += 1) currentLines.push(lines[k]!);
        i = next;
        continue;
      }
      blocks.push(currentLines.join("\n"));
      currentLines = [];
      lastNonBlankLine = "";
      listState = null;
      i = next;
      continue;
    }

    if (RE_FOOTNOTE_DEF.test(line) || RE_REF_DEF.test(line)) return null;

    const openedFence = tryOpenFence(line, listState !== null);
    if (openedFence !== null) {
      fence = openedFence;
      currentLines.push(line);
      lastNonBlankLine = line;
      if (!openedFence.indented) listState = null;
      i += 1;
      continue;
    }

    inHtmlComment = updateHtmlCommentState(line, inHtmlComment);

    const listMatch = RE_LIST_ITEM.exec(line);
    if (listMatch !== null) {
      const indent = visualIndent(listMatch[1]!);
      const ordered = /\d/.test(listMatch[2]!);
      if (listState === null || indent < listState.indent || (indent === listState.indent && ordered !== listState.ordered)) {
        listState = { indent, ordered };
      }
    } else if (listState !== null) {
      if (visualIndent(line) < listState.indent + 2) listState = null;
    }

    currentLines.push(line);
    lastNonBlankLine = line;
    i += 1;
  }

  if (currentLines.length > 0) blocks.push(currentLines.join("\n"));
  return blocks;
}

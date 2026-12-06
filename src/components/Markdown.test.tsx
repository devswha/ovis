import { afterEach, beforeEach, expect, jest, spyOn, test } from "bun:test";
import { act, createElement } from "react";

import { openPage, type Page } from "../lib/page.fixture.ts";

import * as markdown from "../../shared/markdown.ts";
import { parseMarkdown } from "../../shared/markdown.ts";
import * as markdownCache from "../lib/markdownCache.ts";
import { SettingsProvider, useSettings } from "../lib/settings.ts";
import * as svgFigure from "../lib/svgFigure.ts";
import { PREVIEW_CHUNK_ELEMENTS } from "../lib/textPreview.ts";
import { clearKatexCache, clearSeenStreamingText, loadKatex, Markdown, ProgressiveMarkdown, seenStreamingRetentionForTest } from "./Markdown.tsx";

let page: Page;

beforeEach(() => {
  page = openPage();
  clearSeenStreamingText();
  clearKatexCache();
  markdownCache.clearMarkdownCache();
  Object.defineProperty(page.window.navigator, "languages", { configurable: true, value: ["en"] });
  jest.useFakeTimers();
});

afterEach(async () => {
  jest.useRealTimers();
  await page.close();
});

test("a long Markdown preview is partial until its last chunk commits with all headings", async () => {
  const headingCount = PREVIEW_CHUNK_ELEMENTS + 1;
  const blocks = parseMarkdown(Array.from({ length: headingCount }, (_, index) => `# Section ${index + 1}`).join("\n\n"));
  await page.render(createElement(SettingsProvider, { children: createElement(ProgressiveMarkdown, { blocks }) }));
  const preview = page.one("div");
  expect(preview.getAttribute("data-drawn")).toBe("partial");

  for (let step = 0; step < 10 && preview.getAttribute("data-drawn") === "partial"; step++) {
    await act(async () => { jest.runOnlyPendingTimers(); });
  }
  expect(preview.getAttribute("data-drawn")).toBe("complete");
  expect(preview.querySelectorAll('[class="markdown-h1"]')).toHaveLength(headingCount);
});

test("SvgFigure ignores unrelated root style updates like --app-height and rebuilds on real palette changes", async () => {
  jest.useRealTimers();
  const prevMo = Object.getOwnPropertyDescriptor(globalThis, "MutationObserver");
  Object.defineProperty(globalThis, "MutationObserver", { configurable: true, value: page.window.MutationObserver });
  const urlSpy = spyOn(svgFigure, "svgFigureUrl");
  try {
    const waitStyleMutation = (mutate: () => void): Promise<void> =>
      new Promise((resolve) => {
        const mo = new MutationObserver(() => {
          mo.disconnect();
          resolve();
        });
        mo.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
        mutate();
      });

    const svg = "```svg\n<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"10\" height=\"10\"><rect width=\"10\" height=\"10\"/></svg>\n```";
    document.documentElement.style.setProperty("--text", "#111111");
    await page.render(createElement(SettingsProvider, { children: createElement(Markdown, { children: svg }) }));
    await act(async () => {
      await waitStyleMutation(() => document.documentElement.style.setProperty("--test-ready", "1"));
    });
    const initialCalls = urlSpy.mock.calls.length;
    expect(initialCalls).toBeGreaterThanOrEqual(1);

    // Unrelated root inline style change (--app-height) must not rebuild the SVG data URL.
    await act(async () => {
      await waitStyleMutation(() => document.documentElement.style.setProperty("--app-height", "720px"));
    });
    expect(urlSpy.mock.calls.length).toBe(initialCalls);

    // Changing an actual palette variable must rebuild the SVG data URL.
    await act(async () => {
      await waitStyleMutation(() => document.documentElement.style.setProperty("--text", "#222222"));
    });
    expect(urlSpy.mock.calls.length).toBe(initialCalls + 1);
  } finally {
    urlSpy.mockRestore();
    if (prevMo) Object.defineProperty(globalThis, "MutationObserver", prevMo);
    else Reflect.deleteProperty(globalThis, "MutationObserver");
  }
});

test("plain Markdown links work across SettingsProvider updates without throwing outside a provider", async () => {
  jest.useRealTimers();
  let toggleReuse: (() => void) | null = null;
  function Harness() {
    const { update } = useSettings();
    toggleReuse = () => update((s) => ({ reuseExternalLinkTab: !s.reuseExternalLinkTab }));
    return createElement(Markdown, { children: "Visit [example](https://example.com) now." });
  }
  await page.render(createElement(SettingsProvider, { children: createElement(Harness) }));
  expect(page.one("a").getAttribute("href")).toBe("https://example.com");
  await act(async () => { toggleReuse?.(); });
  expect(page.one("a").textContent).toBe("example");
});

test("streaming Markdown splits settled prefix blocks, preserves DOM nodes, and only heals the trailing block", async () => {
  const first = "First settled paragraph.";
  const secondInitial = "Second **active";
  const secondNext = "Second **active** line.";
  const parseSpy = spyOn(markdown, "parseMarkdown");
  const cacheSpy = spyOn(markdownCache, "parseCachedMarkdown");
  try {
    await page.render(createElement(SettingsProvider, {
      children: createElement(Markdown, { children: first, streaming: true }),
    }));
    const wrapper = page.one(".markdown");
    expect(wrapper.getAttribute("data-streaming")).toBe("true");
    const firstParagraphNode = page.container.querySelectorAll("p")[0];
    expect(firstParagraphNode?.textContent).toBe(first);

    // Block 1 arrives: block 0 promotes from active -> settled in-place without remounting its <p>.
    await page.render(createElement(SettingsProvider, {
      children: createElement(Markdown, { children: `${first}\n\n${secondInitial}`, streaming: true }),
    }));
    await act(async () => { jest.advanceTimersByTime(320); });

    const paragraphsAfterSplit = page.container.querySelectorAll("p");
    expect(paragraphsAfterSplit).toHaveLength(2);
    expect(paragraphsAfterSplit[0]).toBe(firstParagraphNode);
    expect(paragraphsAfterSplit[1]?.querySelector("strong")?.textContent).toBe("active");

    parseSpy.mockClear();
    cacheSpy.mockClear();

    // Updating the trailing block skips settled prefix blocks completely (memoized).
    await page.render(createElement(SettingsProvider, {
      children: createElement(Markdown, { children: `${first}\n\n${secondNext}`, streaming: true }),
    }));
    await act(async () => { jest.advanceTimersByTime(320); });

    expect(page.container.querySelectorAll("p")[0]).toBe(firstParagraphNode);
    expect(cacheSpy).not.toHaveBeenCalled();
    expect(parseSpy).toHaveBeenCalledTimes(1);
    expect(parseSpy.mock.calls[0]?.[0]).toBe(secondNext);
  } finally {
    parseSpy.mockRestore();
    cacheSpy.mockRestore();
  }
});

test("streaming Markdown suppresses entry fade on remount of already-seen text and omits data-streaming when settled", async () => {
  const text = "Settled prefix.\n\nActive tail.";
  await page.render(createElement(SettingsProvider, {
    children: createElement(Markdown, { children: text, streaming: true }),
  }));
  expect(page.one(".markdown").getAttribute("data-streaming")).toBe("true");

  // Unmount (e.g. switch pane) and remount with the exact same still-streaming text: no re-fade.
  await page.render(null);
  await page.render(createElement(SettingsProvider, {
    children: createElement(Markdown, { children: text, streaming: true }),
  }));
  expect(page.one(".markdown").getAttribute("data-streaming")).toBeNull();

  // As soon as new text appends, data-streaming activates so newly appended blocks fade in.
  await page.render(createElement(SettingsProvider, {
    children: createElement(Markdown, { children: `${text}\n\nNewly arrived block.`, streaming: true }),
  }));
  await act(async () => { jest.advanceTimersByTime(320); });
  expect(page.one(".markdown").getAttribute("data-streaming")).toBe("true");
  expect(page.container.querySelectorAll("p")).toHaveLength(3);

  // Completed turns never set data-streaming.
  await page.render(createElement(SettingsProvider, {
    children: createElement(Markdown, { children: `${text}\n\nNewly arrived block.`, streaming: false }),
  }));
  expect(page.one(".markdown").getAttribute("data-streaming")).toBeNull();
});

test("streaming Markdown falls back to single-pass parse when reference links or footnotes appear", async () => {
  const doc = "Read [the docs][d].\n\n[d]: https://example.com";
  await page.render(createElement(SettingsProvider, {
    children: createElement(Markdown, { children: doc, streaming: true }),
  }));
  const wrapper = page.one(".markdown");
  expect(wrapper.getAttribute("data-streaming")).toBe("true");
  expect(wrapper.textContent).toContain("Read [the docs][d].");
});

test("streaming Markdown progressively reveals coarse chunks within <= 320ms while mounting immediately", async () => {
  const initial = "Opening sentence.";
  const coarseUpdate = `${initial}\n\nThis entire second paragraph arrived in one transcript flush and should reveal progressively in bounded steps.`;

  await page.render(createElement(SettingsProvider, {
    children: createElement(Markdown, { children: initial, streaming: true }),
  }));
  expect(page.one(".markdown").textContent).toBe(initial);

  await page.render(createElement(SettingsProvider, {
    children: createElement(Markdown, { children: coarseUpdate, streaming: true }),
  }));
  // Has not dumped the whole new paragraph on frame 0.
  expect(page.one(".markdown").textContent).toBe(initial);

  await act(async () => { jest.advanceTimersByTime(320); });
  expect(page.container.querySelectorAll("p")).toHaveLength(2);
  expect(page.container.querySelectorAll("p")[1]?.textContent).toContain("bounded steps.");
});

test("MathExpression caches rendered KaTeX markup across remounts, separates inline vs display keys, and enforces LRU eviction at 512 entries", async () => {
  jest.useRealTimers();
  const katex = await loadKatex();
  const renderSpy = spyOn(katex, "renderToString");
  try {
    // First render of inline + display of the same formula typesets each mode once.
    const doc = "Inline $x^2 + 1$ and repeated $x^2 + 1$.\n\n$$\nx^2 + 1\n$$";
    await page.render(createElement(SettingsProvider, { children: createElement(Markdown, { children: doc }) }));
    expect(page.container.querySelectorAll(".markdown-math")).toHaveLength(2);
    expect(page.container.querySelectorAll(".markdown-math-display")).toHaveLength(1);
    expect(page.container.querySelector(".markdown-math .katex")).not.toBeNull();
    expect(page.container.querySelector(".markdown-math-display .katex-display")).not.toBeNull();
    expect(renderSpy).toHaveBeenCalledTimes(2);

    // Unmount and remount with the same formulas: hits cache with zero extra renderToString calls.
    await page.render(null);
    await page.render(createElement(SettingsProvider, { children: createElement(Markdown, { children: doc }) }));
    expect(page.container.querySelectorAll(".markdown-math")).toHaveLength(2);
    expect(page.container.querySelectorAll(".markdown-math-display")).toHaveLength(1);
    expect(renderSpy).toHaveBeenCalledTimes(2);

    // Fill cache past 512 entries: touch entry 0 so entry 1 is least-recently-used and evicted first.
    clearKatexCache();
    renderSpy.mockClear();
    const batch = Array.from({ length: 512 }, (_, i) => `$v_{${i}}$`).join(" ");
    await page.render(createElement(SettingsProvider, { children: createElement(Markdown, { children: batch }) }));
    expect(renderSpy).toHaveBeenCalledTimes(512);

    // Refresh v_0 (LRU promotion), then insert v_512 (evicts v_1, keeps v_0).
    await page.render(createElement(SettingsProvider, { children: createElement(Markdown, { children: "$v_{0}$ $v_{512}$" }) }));
    expect(renderSpy).toHaveBeenCalledTimes(513);

    // v_0 is still cached (0 new calls); v_1 was evicted (1 new call).
    await page.render(createElement(SettingsProvider, { children: createElement(Markdown, { children: "$v_{0}$" }) }));
    expect(renderSpy).toHaveBeenCalledTimes(513);
    await page.render(createElement(SettingsProvider, { children: createElement(Markdown, { children: "$v_{1}$" }) }));
    expect(renderSpy).toHaveBeenCalledTimes(514);
  } finally {
    renderSpy.mockRestore();
  }
});

test("streaming Markdown bounds seen-streaming memory across long streams and after unmount", async () => {
  const base = "a".repeat(65_000);
  for (let i = 1; i <= 64; i += 1) {
    await page.render(createElement(SettingsProvider, {
      children: createElement(Markdown, { children: `${base} rev-${i}`, streaming: true }),
    }));
  }
  await page.render(null);

  const retention = seenStreamingRetentionForTest();
  expect(retention.entries).toBe(1);
  expect(retention.chars).toBeLessThan(100);

  // Revisiting the latest streaming revision still suppresses entry fade until new text arrives.
  await page.render(createElement(SettingsProvider, {
    children: createElement(Markdown, { children: `${base} rev-64`, streaming: true }),
  }));
  expect(page.one(".markdown").getAttribute("data-streaming")).toBeNull();
});

test("streamed, settled, and remounted code blocks render identical contents with a four-backtick line", async () => {
  const doc = "```markdown\nexample\n````\n\nFollowing paragraph.";
  await page.render(createElement(SettingsProvider, {
    children: createElement(Markdown, { children: doc, streaming: true }),
  }));
  const streamedCode = page.container.querySelector("pre code")?.textContent;
  const streamedParas = page.container.querySelectorAll("p").length;

  await page.render(createElement(SettingsProvider, {
    children: createElement(Markdown, { children: doc, streaming: false }),
  }));
  const settledCode = page.container.querySelector("pre code")?.textContent;
  const settledParas = page.container.querySelectorAll("p").length;

  await page.render(null);
  await page.render(createElement(SettingsProvider, {
    children: createElement(Markdown, { children: doc, streaming: false }),
  }));
  const remountedCode = page.container.querySelector("pre code")?.textContent;
  const remountedParas = page.container.querySelectorAll("p").length;

  expect(streamedCode).toBe(remountedCode);
  expect(settledCode).toBe(remountedCode);
  expect(streamedParas).toBe(remountedParas);
  expect(settledParas).toBe(remountedParas);
  expect(remountedCode).toContain("Following paragraph.");
});

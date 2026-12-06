import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { act, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { openPage, type Page } from "../lib/page.fixture.ts";
import * as clipboard from "../lib/clipboard.ts";

import type { ConversationPart, ConversationTurn, OmoTaskResult } from "../../shared/protocol.ts";
import { CHAT_DISCLOSURE_EVENT, ChatRowMemoryContext, type ChatRowMemory } from "../lib/chatRowState.tsx";
import { SettingsProvider } from "../lib/settings.ts";
import { imageMention } from "../lib/compose.ts";
import { ImageViewerContext } from "./ChatWork.tsx";
import { OpenFileContext } from "../lib/filePaths.ts";
import { Turn } from "./ChatTurn.tsx";

const text = (value: string): ConversationPart => ({ kind: "text", text: value });
const tool = (command: string): ConversationPart => ({ kind: "tool", name: "Bash", summary: command, input: JSON.stringify({ command }), output: "" });

type Folds = { showThinking?: boolean; expandThinking?: boolean; foldWork?: boolean; requestDetails?: boolean };

const render = (parts: ConversationPart[], state: { live: boolean; waiting?: boolean }, role: ConversationTurn["role"] = "assistant", folds: Folds = {}, memory?: ChatRowMemory): string => {
  const turn: ConversationTurn = { role, ts: "2026-01-01T12:00:00Z", end_ts: "2026-01-01T12:01:00Z", parts };
  const languages = Object.getOwnPropertyDescriptor(navigator, "languages");
  Object.defineProperty(navigator, "languages", { configurable: true, value: ["en"] });
  try {
    const chat = createElement(SettingsProvider, { children: createElement(Turn, {
      paneId: "w1:p1", turn, rowKey: "turn:1", live: state.live, waiting: state.waiting ?? false, showThinking: false, ...folds,
    }) });
    return renderToStaticMarkup(memory === undefined ? chat : createElement(ChatRowMemoryContext.Provider, { value: memory, children: chat }));
  } finally {
    if (languages) Object.defineProperty(navigator, "languages", languages);
    else Reflect.deleteProperty(navigator, "languages");
  }
};

const titles = (html: string) => [...html.matchAll(/class="work-block-title">(?:<svg[^>]*>.*?<\/svg>)*(?:<span class="work-block-title-text">)?([^<]*)</g)].map((match) => match[1]);
const expanded = (html: string) => [...html.matchAll(/class="work-block-head" aria-expanded="(true|false)"/g)].map((match) => match[1] === "true");
const thoughtsOpen = (html: string) => [...html.matchAll(/class="work-row work-row-thinking"><button type="button" class="work-row-head" aria-expanded="(true|false)"/g)].map((match) => match[1] === "true");
const reasoning: ConversationPart = { kind: "thinking", text: "Weighing it." };

describe("a bash-mode command", () => {
  it("shows the command, then what it printed, and the output of a failed one as an error", () => {
    const html = render([{ kind: "shell", command: "ls missing", stdout: "", stderr: "ls: missing: No such file or directory" }], { live: false }, "user");
    expect(html).toContain('<code>ls missing</code>');
    expect(html).toContain('<pre class="chat-tool-io chat-shell-stderr">ls: missing: No such file or directory</pre>');
    expect(render([{ kind: "shell", command: "true" }], { live: false }, "user")).not.toContain("<pre");
    expect(render([{ kind: "shell", command: "true", stdout: "", stderr: "" }], { live: false }, "user")).not.toContain("<pre");
  });
});

describe("an agent turn's work blocks", () => {
  it("shows a structured edit once and preserves its separate completion output", () => {
    const edit = { path: "note.txt", before: "old note", after: "new note" };
    const memory: ChatRowMemory = { toggles: new Map([["tool:0", true]]), outputs: new Map(), runs: new Map(), dormant: new Map() };
    const legacy = "--- note.txt\nold note\n+++ note.txt\nnew note";
    for (const result of ["", "\ncompleted"]) {
      const html = render([{ kind: "tool", name: "edit", input: "", output: legacy + result, summary: "", edits: [edit] }], { live: true }, "assistant", { foldWork: false }, memory);
      expect(html.match(/new note/g)).toHaveLength(1);
      expect(html.includes("chat-tool-output")).toBe(result !== "");
      if (result) expect(html).toContain("completed");
    }
  });
  it("says Working… for a running turn that has written no work or words yet", () => {
    for (const parts of [[], [text("\n\n")]]) {
      const html = render(parts, { live: true });
      expect(html).toContain("work-block is-live is-pending");
      expect(html).toContain('class="work-block-wool"');
      expect(html).toContain('class="work-block-spark"');
      expect(titles(html)).toEqual(["Working…"]);
      expect(titles(render(parts, { live: false }))).toEqual([]);
    }
    const waitingHtml = render([tool("git status")], { live: true, waiting: true });
    expect(waitingHtml).not.toContain('class="work-block-wool"');
    expect(waitingHtml).not.toContain('class="work-block-spark"');
    expect(titles(waitingHtml)).toEqual(["Needs you"]);
    const doneHtml = render([tool("git status")], { live: false });
    expect(doneHtml).not.toContain('class="work-block-wool"');
    expect(doneHtml).not.toContain('class="work-block-spark"');
  });

  it("draws each run where the agent ran it, with the turn's state and duration on the last", () => {
    const parts = [text("Checking first."), tool("ls"), text("Now the loans."), tool("cat loans"), text("No book is on loan.")];
    const settled = render(parts, { live: false });
    const order = ["Checking first.", "Worked<", "Now the loans.", "Worked for 1m", "No book is on loan."].map((needle) => settled.indexOf(needle));
    expect(order.every((at, index) => at >= 0 && (index === 0 || at > order[index - 1]!))).toBe(true);
    expect(titles(settled)).toEqual(["Worked", "Worked for 1m"]);
    expect(expanded(settled)).toEqual([false, false]);
    const live = render(parts, { live: true });
    expect(titles(live)).toEqual(["Worked", "Working…"]);
    expect(expanded(live)).toEqual([false, false]);
    expect(expanded(render(parts, { live: true }, "assistant", { foldWork: false }))).toEqual([false, true]);
    expect(titles(render(parts, { live: true, waiting: true }))).toEqual(["Worked", "Needs you"]);
  });

  it("names an MCP tool's row by its server and tool, keeping its id in the title (#3875)", () => {
    const id = "mcp__claude_ai_HomeAssistant__get_entity_state";
    const part: ConversationPart = { kind: "tool", name: id, summary: "light.kitchen", input: JSON.stringify({ entity_id: "light.kitchen" }), output: "on" };
    const html = render([part], { live: true }, "assistant", { foldWork: false });
    expect(html).toContain('<span class="work-row-name">HomeAssistant get_entity_state</span>');
    expect(html).toContain(`title="${id} · light.kitchen"`);
    expect(html).not.toContain(`>${id}<`);
    const memory: ChatRowMemory = { toggles: new Map([["tool:0", true]]), outputs: new Map(), runs: new Map(), dormant: new Map() };
    expect(render([part], { live: true }, "assistant", { foldWork: false }, memory)).toContain(`<p class="work-row-tool">${id}</p>`);
  });

  it("keeps one block for tools followed by the answer", () => {
    const html = render([tool("ls"), tool("cat a"), text("Done.")], { live: false });
    expect(titles(html)).toEqual(["Worked for 1m"]);
    expect(html.indexOf("Worked for 1m")).toBeLessThan(html.indexOf("Done."));
  });
});

describe("the folds Settings → Chat starts a turn with", () => {
  const commentary = (value: string): ConversationPart => ({ kind: "text", text: value, phase: "commentary" });

  it("starts every work block folded with Collapse work on (and by default), including running and waiting blocks", () => {
    const parts = [tool("ls"), tool("cat a")];
    const running = render(parts, { live: true }, "assistant", { foldWork: true });
    expect(titles(running)).toEqual(["Working…"]);
    expect(expanded(running)).toEqual([false]);
    expect(running).toContain("2 commands");
    expect(expanded(render(parts, { live: true, waiting: true }, "assistant", { foldWork: true }))).toEqual([false]);
    expect(expanded(render([...parts, commentary("Still looking.")], { live: false }, "assistant", { foldWork: true }))).toEqual([false]);
    expect(expanded(render(parts, { live: true }))).toEqual([false]);
    expect(expanded(render(parts, { live: true, waiting: true }))).toEqual([false]);
    expect(expanded(render(parts, { live: true }, "assistant", { foldWork: false }))).toEqual([true]);
    expect(expanded(render(parts, { live: true, waiting: true }, "assistant", { foldWork: false }))).toEqual([true]);
    expect(expanded(render([...parts, commentary("Still looking.")], { live: false }, "assistant", { foldWork: false }))).toEqual([true]);
  });

  it("starts the agent's reasoning open with Expand thinking on, and folded otherwise (#2346)", () => {
    const parts = [reasoning, tool("ls")];
    const open = render(parts, { live: true }, "assistant", { showThinking: true, expandThinking: true, foldWork: false });
    expect(thoughtsOpen(open)).toEqual([true]);
    expect(open).toContain("Weighing it.");
    const folded = render(parts, { live: true }, "assistant", { showThinking: true, foldWork: false });
    expect(thoughtsOpen(folded)).toEqual([false]);
    expect(folded).not.toContain("Weighing it.");
    expect(thoughtsOpen(render(parts, { live: true }, "assistant", { expandThinking: true, foldWork: false }))).toEqual([]);
  });
});

describe("Compaction and failed requests (#901)", () => {
  const failed = (error: string): ConversationPart => ({ kind: "text", text: `Error: ${error}`, failed: true });
  const rows = (html: string) => [...html.matchAll(/class="chat-skill(?: is-error)? chat-failed-requests"(?: open="")?><summary>.*?<span class="chat-skill-name">([^<]*)</g)].map((match) => match[1]);
  const opened = (html: string) => [...html.matchAll(/class="chat-skill(?: is-error)? chat-failed-requests"( open="")?>/g)].map((match) => match[1] !== undefined);
  const alerting = (html: string) => [...html.matchAll(/class="chat-skill( is-error)? chat-failed-requests"/g)].map((match) => match[1] !== undefined);

  it("draws each failed request as its error line while off, as before", () => {
    const html = render([failed("503 overloaded"), failed("Connection error."), text("hello")], { live: false });
    expect(rows(html)).toEqual([]);
    expect(html).toContain("Error: 503 overloaded");
    expect(html).toContain("Error: Connection error.");
  });

  it("gathers a run of failed requests into one row, saying whether another request followed", () => {
    const on = { requestDetails: true };
    const retried = render([failed("503 overloaded"), failed("Connection error."), text("hello")], { live: false }, "assistant", on);
    expect(rows(retried)).toEqual(["2 requests failed, then tried again"]);
    expect(alerting(retried)).toEqual([false]);
    expect(retried).toContain("<li>503 overloaded</li><li>Connection error.</li>");
    expect(retried).not.toContain("Error: 503");
    expect(retried).toContain("hello");
    const alone = render([failed("401 unauthorized")], { live: false }, "assistant", on);
    expect(rows(alone)).toEqual(["Request failed"]);
    expect(alerting(alone)).toEqual([true]);
    const apart = render([failed("a"), text("partial"), failed("b")], { live: false }, "assistant", on);
    expect(rows(apart)).toEqual(["Request failed, then tried again", "Request failed"]);
    expect(alerting(apart)).toEqual([false, true]);
    expect(opened(alone)).toEqual([true]);
    expect(opened(retried)).toEqual([false]);
    expect(opened(apart)).toEqual([false, true]);
    expect(opened(render([failed("401 unauthorized")], { live: true }, "assistant", on))).toEqual([false]);
  });

  it("names the token counts a compaction recorded only while on", () => {
    const card: ConversationPart = { kind: "compact", text: "folded", tokens_before: 761969, tokens_saved: 493241 };
    const summary = (html: string) => html.match(/<summary>(.*?)<\/summary>/)?.[1] ?? "";
    expect(summary(render([card], { live: false }, "user", { requestDetails: true }))).toContain("Conversation compacted · 762k tokens before · 493k tokens saved");
    expect(summary(render([card], { live: false }, "user"))).not.toContain("tokens");
    expect(summary(render([{ kind: "compact", text: "folded" }], { live: false }, "user", { requestDetails: true }))).not.toContain("tokens");
  });
});

describe("a run of todo updates, opened", () => {
  const LIST = ["Read the fixture", "Patch the parser"];
  const todo = (id: string, ops: unknown[], done: number): ConversationPart => ({
    kind: "tool", name: "todo", summary: "todo", input: JSON.stringify({ ops }), call_id: id,
    output: `Overall: ${done}/${LIST.length} done.\n  Fix:\n${LIST.map((item, index) => `    - [${index < done ? "X" : " "}] ${item}`).join("\n")}`,
  });

  it("shows each update's own input and output, not only the list it left (#1601)", () => {
    const parts = [todo("t1", [{ op: "init", list: [{ phase: "Fix", items: LIST }] }], 0), todo("t2", [{ op: "done", task: LIST[0] }], 1)];
    const memory: ChatRowMemory = { toggles: new Map([["tool:0", true], ["tool:1", true]]), outputs: new Map(), runs: new Map(), dormant: new Map() };
    const languages = Object.getOwnPropertyDescriptor(navigator, "languages");
    Object.defineProperty(navigator, "languages", { configurable: true, value: ["en"] });
    let html: string;
    try {
      html = renderToStaticMarkup(createElement(ChatRowMemoryContext.Provider, { value: memory, children: createElement(SettingsProvider, { children: createElement(Turn, {
        paneId: "w1:p1", turn: { role: "assistant", ts: "2026-01-01T12:00:00Z", parts }, rowKey: "turn:1", live: true, waiting: false, showThinking: false, foldWork: false,
      }) }) }));
    } finally {
      if (languages) Object.defineProperty(navigator, "languages", languages);
      else Reflect.deleteProperty(navigator, "languages");
    }
    const attempts = html.slice(html.indexOf("work-todo-attempts"));
    expect(html).toContain("work-todo-attempts");
    expect(attempts.match(/aria-expanded="true"/g)?.length).toBe(2);
    for (const [op, done] of [["init", 0], ["done", 1]] as const) {
      expect(attempts).toContain(`&quot;op&quot;: &quot;${op}&quot;`);
      expect(attempts).toContain(`Overall: ${done}/2 done.`);
    }
  });

  it("shows a lone whole-list update opened as its list by status, a cancelled item as dropped", () => {
    // one opencode `todowrite`, as opencode 2.2.2 stored it: the list is the input, the answer only counts
    const part: ConversationPart = {
      kind: "tool", name: "todowrite", summary: "todowrite", call_id: "call_todo_1", state: "ok",
      input: JSON.stringify({ todos: [{ content: "Reproduce", status: "completed" }, { content: "Fix", status: "in_progress" }, { content: "Add a test", status: "cancelled" }] }, null, 2),
      output: "Todos updated: 1/3 completed, 1 in progress, 1 cancelled. In progress: \"Fix\"",
    };
    const memory: ChatRowMemory = { toggles: new Map([["tool:0", true]]), outputs: new Map(), runs: new Map(), dormant: new Map() };
    const languages = Object.getOwnPropertyDescriptor(navigator, "languages");
    Object.defineProperty(navigator, "languages", { configurable: true, value: ["en"] });
    let html: string;
    try {
      html = renderToStaticMarkup(createElement(ChatRowMemoryContext.Provider, { value: memory, children: createElement(SettingsProvider, { children: createElement(Turn, {
        paneId: "w1:p1", turn: { role: "assistant", ts: "2026-01-01T12:00:00Z", parts: [part] }, rowKey: "turn:1", live: true, waiting: false, showThinking: false, foldWork: false,
      }) }) }));
    } finally {
      if (languages) Object.defineProperty(navigator, "languages", languages);
      else Reflect.deleteProperty(navigator, "languages");
    }
    expect([...html.matchAll(/class="todo-item is-([a-z_]+)"/g)].map((match) => match[1])).toEqual(["completed", "in_progress", "dropped"]);
  });
});

describe("an agent turn's folded work, drawn again", () => {
  const commentary = (value: string): ConversationPart => ({ kind: "text", text: value, phase: "commentary" });
  const answer = (value: string): ConversationPart => ({ kind: "text", text: value, phase: "final_answer" });
  let memory: ChatRowMemory;
  let page: Page;
  let resizeObserver: PropertyDescriptor | undefined;

  const view = (parts: ConversationPart[], folds: Folds = { foldWork: false }) => createElement(ChatRowMemoryContext.Provider, { value: memory, children: createElement(SettingsProvider, { children: createElement(Turn, {
    paneId: "w1:p1", turn: { role: "assistant", ts: "2026-01-01T12:00:00Z", parts }, rowKey: "turn:1", live: true, waiting: false, showThinking: false, ...folds,
  }) }) });
  const draw = async (parts: ConversationPart[], folds: Folds = { foldWork: false }) => {
    await page.render(view(parts, folds));
  };
  const heads = () => [...page.container.querySelectorAll<HTMLButtonElement>('button[class="work-block-head"]')];
  const opened = () => heads().map((node) => node.getAttribute("aria-expanded"));
  const toggle = async (index: number) => { await act(async () => { heads()[index]!.click(); }); };
  const thoughts = () => [...page.container.querySelectorAll<HTMLButtonElement>('div[class="work-row work-row-thinking"] button')];
  const thoughtOpened = () => thoughts().map((node) => node.getAttribute("aria-expanded"));
  const remount = async (parts: ConversationPart[], folds: Folds = {}) => {
    await page.render(null);
    await draw(parts, folds);
  };
  const nextMessage = async (parts: ConversationPart[], folds: Folds = {}) => {
    memory = { toggles: new Map(), outputs: new Map(), runs: new Map(), dormant: new Map() };
    await remount(parts, folds);
  };

  it("keeps a work block as the reader opened or closed it for its message, whatever Collapse work says", async () => {
    const fold = { foldWork: true };
    await draw([tool("ls")], fold);
    expect(opened()).toEqual(["false"]);
    await toggle(0);
    expect(opened()).toEqual(["true"]);
    await draw([tool("ls"), tool("cat a")], fold);
    expect(opened()).toEqual(["true"]);
    await remount([tool("ls"), tool("cat a")], fold);
    expect(opened()).toEqual(["true"]);
    await draw([tool("ls"), tool("cat a")]);
    await toggle(0);
    await draw([tool("ls"), tool("cat a")], fold);
    await draw([tool("ls"), tool("cat a")]);
    expect(opened()).toEqual(["false"]);
    await nextMessage([tool("ls")], fold);
    expect(opened()).toEqual(["false"]);
    await draw([tool("ls")]);
    expect(opened()).toEqual(["true"]);
  });

  it("keeps reasoning as the reader opened or closed it for its message, whatever Expand thinking says", async () => {
    const expand = { showThinking: true, expandThinking: true, foldWork: false };
    await draw([reasoning, tool("ls")], expand);
    expect(thoughtOpened()).toEqual(["true"]);
    await act(async () => { thoughts()[0]!.click(); });
    expect(thoughtOpened()).toEqual(["false"]);
    await draw([reasoning, tool("ls"), tool("cat a")], expand);
    expect(thoughtOpened()).toEqual(["false"]);
    await remount([reasoning, tool("ls"), tool("cat a")], expand);
    expect(thoughtOpened()).toEqual(["false"]);
    await nextMessage([reasoning, tool("ls")], expand);
    expect(thoughtOpened()).toEqual(["true"]);
    await draw([reasoning, tool("ls")], { showThinking: true, foldWork: false });
    expect(thoughtOpened()).toEqual(["false"]);
  });

  beforeEach(() => {
    page = openPage();
    resizeObserver = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
    Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, value: page.window.ResizeObserver });
    memory = { toggles: new Map(), outputs: new Map(), runs: new Map(), dormant: new Map() };
  });

  afterEach(async () => {
    await page.close();
    if (resizeObserver) Object.defineProperty(globalThis, "ResizeObserver", resizeObserver);
    else Reflect.deleteProperty(globalThis, "ResizeObserver");
  });

  it("keeps a block folded when the words before its tools join it (#2063)", async () => {
    for (const [before, after] of [[text("Checking."), commentary("Checking.")], [commentary(""), commentary("Checking.")]] as const) {
      memory = { toggles: new Map(), outputs: new Map(), runs: new Map(), dormant: new Map() };
      await draw([before, tool("ls")]);
      await toggle(0);
      expect(opened()).toEqual(["false"]);
      await draw([after, tool("ls")]);
      expect(opened()).toEqual(["false"]);
      await remount([after, tool("ls")]);
      expect(opened()).toEqual(["false"]);
      await page.render(null);
    }
  });

  it("keeps a block folded when it merges with reasoning the chat does not show (#2111)", async () => {
    const reasoning: ConversationPart = { kind: "thinking", text: "Weighing it." };
    await draw([reasoning, text("Checking."), tool("ls")]);
    expect(opened()).toEqual(["true"]);
    await toggle(0);
    expect(opened()).toEqual(["false"]);
    await draw([reasoning, commentary("Checking."), tool("ls")]);
    expect(opened()).toEqual(["false"]);
    await remount([reasoning, commentary("Checking."), tool("ls")]);
    expect(opened()).toEqual(["false"]);
    await draw([reasoning, answer("Checking."), tool("ls")]);
    expect(opened()).toEqual(["false"]);
    await remount([reasoning, answer("Checking."), tool("ls")]);
    expect(opened()).toEqual(["false"]);
  });

  it("keeps a block's fold while its run is hidden reasoning alone, until it draws again", async () => {
    const reasoning: ConversationPart = { kind: "thinking", text: "Weighing it." };
    await draw([commentary("Checking."), reasoning]);
    await toggle(0);
    expect(opened()).toEqual(["false"]);
    await draw([answer("Checking."), reasoning]);
    expect(opened()).toEqual([]);
    await draw([answer("Checking."), { ...reasoning, text: "Weighing it again." }]);
    expect(opened()).toEqual([]);
    await draw([answer("Checking."), { ...reasoning, text: "Weighing it again." }, tool("ls")]);
    expect(opened()).toEqual(["false"]);
    await remount([answer("Checking."), { ...reasoning, text: "Weighing it again." }, tool("ls")]);
    expect(opened()).toEqual(["false"]);
  });

  it("keeps a merged block's fold when a part leaves it", async () => {
    await draw([tool("ls"), text("One shelf."), commentary("Checking it.")]);
    expect(opened()).toEqual(["false", "true"]);
    await toggle(1);
    await toggle(1);
    await draw([tool("ls"), commentary("One shelf."), commentary("Checking it.")]);
    expect(opened()).toEqual(["true"]);
    await toggle(0);
    expect(opened()).toEqual(["false"]);
    await draw([tool("ls"), commentary("One shelf."), answer("Checking it.")]);
    expect(opened()).toEqual(["false"]);
    await remount([tool("ls"), commentary("One shelf."), answer("Checking it.")]);
    expect(opened()).toEqual(["false"]);
  });
});

describe("a user message's images", () => {
  const shot = "/work/My App/.ovis/paste-20261202-080000-0a1b2c3d.png";
  const other = "/work/.ovis/shot-20261202-080100-0a1b2c3e.png";
  const chips = (html: string) => [...html.matchAll(/class="markdown-image-chip"[^>]*>([^<]*)</g)].map((match) => match[1]);
  const numbers = (html: string) => [...html.matchAll(/class="chat-user-image-number"[^>]*>([^<]*)</g)].map((match) => match[1]);
  const bubble = (html: string) => (/class="chat-bubble-body">(.*?)<\/div><\/div>/s.exec(html)?.[1] ?? "").replace(/<[^>]*>/g, "");

  it("draws each image the words name as a numbered chip in its place, its thumbnail numbered the same, other paths as typed", () => {
    const html = render([text(`${imageMention(shot)}why does this differ from ${imageMention(other)}in @src/app.ts?`)], { live: false }, "user");
    expect(chips(html)).toEqual(["[Image #1]", "[Image #2]"]);
    expect(numbers(html)).toEqual(["[Image #1]", "[Image #2]"]);
    expect(bubble(html)).toBe("[Image #1] why does this differ from [Image #2] in @src/app.ts?");
  });

  it("keeps an image path the user typed as typed, beside its thumbnail: only an upload becomes a chip", () => {
    const html = render([text(`compare @/home/me/new.png with ${imageMention(shot)}please`)], { live: false }, "user");
    expect(numbers(html)).toEqual(["[Image #1]", "[Image #2]"]);
    expect(chips(html)).toEqual(["[Image #2]"]);
    expect(bubble(html)).toBe("compare @/home/me/new.png with [Image #2] please");
  });

  it("numbers the images the words name after the message's attachments", () => {
    const html = render([{ kind: "image", ref: "r", media_type: "image/png" }, text(`see ${imageMention(shot)}`)], { live: false }, "user");
    expect(numbers(html)).toEqual(["[Image #1]", "[Image #2]"]);
    expect(chips(html)).toEqual(["[Image #2]"]);
  });

  it("draws an image whose path holds Markdown's delimiters as its chip, in code too, and keeps them in the words around it", () => {
    const odd = "/home/__tests__/.ovis/paste-20261103-065352-8f69b25b.png";
    const html = render([text(`Explain ${imageMention(odd)}please, **really** and \` @${odd} \` or \`npm test\``)], { live: false }, "user");
    expect(chips(html)).toEqual(["[Image #1]", "[Image #1]"]);
    expect(html).toContain("<strong><span>really</span></strong>");
    expect(html).toContain("<code>npm test</code>");
    expect(bubble(html)).toBe("Explain [Image #1] please, really and  [Image #1]  or npm test");
  });

  it("draws an image named in a code block or display math as its chip too, the rest of the block as typed", () => {
    const html = render([text(`run\n\n\`\`\`sh\nopen @${shot} now\n\`\`\`\n\n$$\nx = @${other}\n$$`)], { live: false }, "user");
    expect(chips(html)).toEqual(["[Image #1]", "[Image #2]"]);
    const blocks = [...html.matchAll(/<pre class="hl-code"><code>(.*?)<\/code><\/pre>/gs)].map((match) => match[1]!.replace(/<[^>]*>/g, ""));
    expect(blocks).toEqual(["open [Image #1] now", "x = [Image #2]"]);
  });

  it("shows a message that is only an image as its thumbnail, with no empty bubble", () => {
    const html = render([text(imageMention(shot))], { live: false }, "user");
    expect(numbers(html)).toEqual(["[Image #1]"]);
    expect(html).not.toContain("chat-bubble");
  });

  it("sets data-count on the user image gallery for single and collage layouts", () => {
    const attach = (n: number): ConversationPart[] =>
      Array.from({ length: n }, (_, index) => ({ kind: "image" as const, ref: `r${index}`, media_type: "image/png" }));
    expect(render(attach(1), { live: false }, "user")).toContain('class="chat-user-images" data-count="1"');
    expect(render(attach(2), { live: false }, "user")).toContain('class="chat-user-images" data-count="2"');
    expect(render(attach(3), { live: false }, "user")).toContain('class="chat-user-images" data-count="3"');
    expect(render(attach(4), { live: false }, "user")).toContain('class="chat-user-images" data-count="many"');
  });

  describe("mounted", () => {
    let page: Page;
    beforeEach(() => { page = openPage(); });
    afterEach(async () => { await page.close(); });

    it("opens the chip's own image in the viewer the thumbnails open", async () => {
      const opened: [string[], number][] = [];
      const turn: ConversationTurn = { role: "user", ts: null, parts: [text(`${imageMention(shot)}and ${imageMention(other)}`)] };
      await page.render(createElement(SettingsProvider, { children: createElement(ImageViewerContext.Provider, {
        value: (images, index) => { opened.push([images.map((image) => image.name), index]); },
        children: createElement(Turn, { paneId: "w1:p1", turn, rowKey: "turn:1", live: false, waiting: false, showThinking: false }),
      }) }));
      const chip = [...page.container.querySelectorAll<HTMLButtonElement>(".markdown-image-chip")][1]!;
      await act(async () => { chip.click(); });
      expect(opened).toEqual([[[shot, other], 1]]);
    });

    it("keeps the other file paths of a plain code block naming an image openable", async () => {
      const files: string[] = [];
      const turn: ConversationTurn = { role: "user", ts: null, parts: [text(`see\n\n\`\`\`text\nsee /work/src/app.ts and @${shot}\n\`\`\``)] };
      await page.render(createElement(SettingsProvider, { children: createElement(OpenFileContext.Provider, { value: (path: string) => { files.push(path); },
        children: createElement(Turn, { paneId: "w1:p1", turn, rowKey: "turn:1", live: false, waiting: false, showThinking: false }) }) }));
      const code = page.container.querySelector("pre")!;
      expect(code.querySelector(".markdown-image-chip")?.textContent).toBe("[Image #1]");
      await act(async () => { code.querySelector<HTMLButtonElement>(".markdown-file")!.click(); });
      expect(files).toEqual(["/work/src/app.ts"]);
    });

    it("opens an image named in a link's words as its own chip, beside the link, not the link", async () => {
      const opened: number[] = [];
      const turn: ConversationTurn = { role: "user", ts: null, parts: [text(`check [ see @${shot} here ](https://example.com) and [**bold @${shot} too**](/work/a.ts)`)] };
      await page.render(createElement(SettingsProvider, { children: createElement(ImageViewerContext.Provider, {
        value: (_images, index) => { opened.push(index); },
        children: createElement(OpenFileContext.Provider, { value: () => {},
          children: createElement(Turn, { paneId: "w1:p1", turn, rowKey: "turn:1", live: false, waiting: false, showThinking: false }) }),
      }) }));
      const chips = [...page.container.querySelectorAll<HTMLButtonElement>(".markdown-image-chip")];
      expect(chips.map((chip) => chip.closest("a, .markdown-file") === null)).toEqual([true, true]);
      expect([...page.container.querySelectorAll("a")].map((link) => link.textContent?.trim())).toEqual(["see", "here"]);
      expect([...page.container.querySelectorAll(".markdown-file strong")].map((label) => label.textContent?.trim())).toEqual(["bold", "too"]);
      const chip = chips[0]!;
      await act(async () => { chip.click(); });
      expect(opened).toEqual([0]);
    });

    it("copies a code block naming an image with its path as typed", async () => {
      const copied = spyOn(clipboard, "copyText").mockImplementation(() => Promise.resolve(true));
      try {
        const turn: ConversationTurn = { role: "user", ts: null, parts: [text(`see\n\n\`\`\`\nopen @${shot}\n\`\`\``)] };
        await page.render(createElement(SettingsProvider, { children: createElement(Turn, { paneId: "w1:p1", turn, rowKey: "turn:1", live: false, waiting: false, showThinking: false }) }));
        await act(async () => { page.container.querySelector<HTMLButtonElement>(".markdown-code-copy")!.click(); });
        expect(copied).toHaveBeenCalledWith(`open @${shot}`);
      } finally { copied.mockRestore(); }
    });
  });
});

describe("background task completions, notices, and teammate messages (B1-B3)", () => {
  const makeTask = (overrides: Partial<OmoTaskResult> = {}): OmoTaskResult => ({
    id: "task-1",
    title: "bun test",
    agent: "command",
    model: null,
    status: "completed",
    duration_ms: 4000,
    turns: null,
    tool_calls: null,
    tokens: null,
    result: "Command exited with code 0.\n\nCommand output:\n42 pass, 0 fail",
    ...overrides,
  });

  const renderTurn = (turn: ConversationTurn, opts: { fresh?: boolean; memory?: ChatRowMemory } = {}): string => {
    const languages = Object.getOwnPropertyDescriptor(navigator, "languages");
    Object.defineProperty(navigator, "languages", { configurable: true, value: ["en"] });
    try {
      const chat = createElement(SettingsProvider, {
        children: createElement(Turn, {
          paneId: "w1:p1", turn, rowKey: "turn:bg", live: false, waiting: false, showThinking: false, fresh: opts.fresh ?? false,
        }),
      });
      return renderToStaticMarkup(opts.memory === undefined ? chat : createElement(ChatRowMemoryContext.Provider, { value: opts.memory, children: chat }));
    } finally {
      if (languages) Object.defineProperty(navigator, "languages", languages);
      else Reflect.deleteProperty(navigator, "languages");
    }
  };

  it("renders collapsed command rows with preview, preserved timestamp, no exit-0 chip, and hidden done text", () => {
    const html = renderTurn({ role: "user", ts: "2026-01-01T12:00:00Z", parts: [{ kind: "task_result", tasks: [makeTask()] }] });
    expect(html).toContain('class="chat-task-results is-settled"');
    expect(html).not.toContain("chat-task-result-dot");
    expect(html).toContain('class="chat-task-result-icon"');
    expect(html).toContain('<span class="chat-task-result-preview">42 pass, 0 fail</span>');
    expect(html).toContain('<span class="visually-hidden">done</span>');
    expect(html).not.toContain("chat-task-result-status");
    expect(html).not.toContain("chat-task-result-exit");
    expect(html).toContain('class="chat-task-result-clock"');
    expect(html).toContain("<time ");
    expect(html).toContain('<span class="chat-task-result-time">4s</span>');
    expect(html).not.toContain("chat-task-result-body");
  });

  it("shows non-zero exit chip and visible failed status without settled recession on failed tasks", () => {
    const failed = makeTask({
      id: "task-fail",
      status: "failed",
      duration_ms: null,
      result: "Command exited with code 2.\n\nCommand output:\nType error in /work/src/app.ts",
    });
    const html = renderTurn({ role: "user", ts: "2026-01-01T12:00:00Z", parts: [{ kind: "task_result", tasks: [failed] }] });
    expect(html).toContain('class="chat-task-results"');
    expect(html).not.toContain("is-settled");
    expect(html).toContain('<span class="chat-task-result-exit">exit 2</span>');
    expect(html).toContain('<span class="chat-task-result-status">failed</span>');
    expect(html).toContain('<span class="chat-task-result-preview">Type error in /work/src/app.ts</span>');
    // When duration_ms is null, timestamp renders inline inside .chat-task-result-time
    expect(html).not.toContain("chat-task-result-clock");
    expect(html).toMatch(/class="chat-task-result-time"><time /);
  });

  it("summarizes multi-task batches with pass/fail rollup, total duration, timestamp, and settled state", () => {
    const allOk = renderTurn({
      role: "user", ts: "2026-01-01T12:00:00Z",
      parts: [{ kind: "task_result", tasks: [
        makeTask({ id: "a", title: "Lint", duration_ms: 2000 }),
        makeTask({ id: "b", title: "Typecheck", duration_ms: 3000 }),
      ] }],
    });
    expect(allOk).toContain('class="chat-task-results is-settled"');
    expect(allOk).toContain("<span>2 background tasks ended</span>");
    expect(allOk).toContain('<span class="chat-task-results-duration">5s</span>');
    expect(allOk).toContain("<time ");

    const mixed = renderTurn({
      role: "user", ts: "2026-01-01T12:00:00Z",
      parts: [{ kind: "task_result", tasks: [
        makeTask({ id: "a", status: "completed", duration_ms: 2000 }),
        makeTask({ id: "b", status: "completed", duration_ms: null }),
        makeTask({ id: "c", status: "failed", duration_ms: 1000, result: "Command exited with code 1.\nBoom" }),
      ] }],
    });
    expect(mixed).toContain('class="chat-task-results"');
    expect(mixed).not.toContain("is-settled");
    expect(mixed).toContain('<span class="chat-task-results-done">2 done</span>');
    expect(mixed).toContain('<span class="chat-task-results-failed">1 failed</span>');
    expect(mixed).toContain('<span class="chat-task-results-duration">3s</span>');
  });

  it("renders notices with .chat-notice, kind classes, smart non-duplicate previews, and data-fresh only when fresh", () => {
    const asyncNotice = renderTurn(
      { role: "user", ts: "2026-01-01T12:00:00Z", parts: [{ kind: "notice", source: "async-result", text: "Background job bg_1 completed.\nPASS all" }] },
      { fresh: true },
    );
    expect(asyncNotice).toContain("chat-notice");
    expect(asyncNotice).toContain('data-fresh="true"');
    expect(asyncNotice).toContain("Background result delivered");
    expect(asyncNotice).toContain('<span class="chat-task-result-preview">Background job bg_1 completed.</span>');

    const errorNotice = renderTurn(
      { role: "user", ts: "2026-01-01T12:00:00Z", parts: [{ kind: "notice", source: "error", text: "rate limited" }] },
      { fresh: false },
    );
    expect(errorNotice).toContain("chat-notice is-failed is-error");
    expect(errorNotice).not.toContain("data-fresh");
    expect(errorNotice).not.toContain("chat-task-result-preview");

    const shellNotice = renderTurn({ role: "user", ts: null, parts: [{ kind: "notice", source: "shell", text: "$ ls\nREADME.md" }] });
    expect(shellNotice).toContain("chat-notice is-command");
    expect(shellNotice).toContain('<span class="chat-task-result-preview">README.md</span>');

    const freshTasks = renderTurn({ role: "user", ts: null, parts: [{ kind: "task_result", tasks: [makeTask()] }] }, { fresh: true });
    expect(freshTasks).toContain('data-fresh="true"');

    const freshTeammate = renderTurn(
      { role: "user", ts: null, parts: [text('<teammate-message teammate_id="reviewer" summary="Checked parser">Looks good</teammate-message>')] },
      { fresh: true },
    );
    expect(freshTeammate).toContain('class="chat-turn chat-teammate-messages" data-fresh="true"');
    expect(freshTeammate).toContain("Checked parser");
  });

  describe("mounted", () => {
    let page: Page;
    let resizeObserver: PropertyDescriptor | undefined;
    let memory: ChatRowMemory;

    beforeEach(() => {
      page = openPage();
      resizeObserver = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
      Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, value: page.window.ResizeObserver });
      memory = { toggles: new Map(), outputs: new Map(), runs: new Map(), dormant: new Map() };
    });

    afterEach(async () => {
      await page.close();
      if (resizeObserver) Object.defineProperty(globalThis, "ResizeObserver", resizeObserver);
      else Reflect.deleteProperty(globalThis, "ResizeObserver");
    });

    it("expands command tasks as monospace pre with clickable file paths, full command header, copy button, and settled toggle", async () => {
      const files: string[] = [];
      const copied = spyOn(clipboard, "copyText").mockImplementation(() => Promise.resolve(true));
      try {
        const longCmd = "bun test ./src/lib/taskResultSummary.test.ts ./src/components/ChatTurn.test.ts --bail";
        const task = makeTask({
          id: "cmd-1",
          title: longCmd,
          agent: "command",
          result: "Command exited with code 0.\n\nCommand output:\nChecked /work/src/app.ts\n**not markdown**",
        });
        const turn: ConversationTurn = { role: "user", ts: "2026-01-01T12:00:00Z", parts: [{ kind: "task_result", tasks: [task] }] };
        await page.render(createElement(ChatRowMemoryContext.Provider, {
          value: memory,
          children: createElement(SettingsProvider, {
            children: createElement(OpenFileContext.Provider, {
              value: (path: string) => { files.push(path); },
              children: createElement(Turn, { paneId: "w1:p1", turn, rowKey: "turn:cmd", live: false, waiting: false, showThinking: false }),
            }),
          }),
        }));

        const section = page.container.querySelector(".chat-task-results")!;
        const head = page.container.querySelector<HTMLButtonElement>(".chat-task-result-head")!;
        expect(section.classList.contains("is-settled")).toBe(true);
        expect(head.getAttribute("aria-expanded")).toBe("false");
        expect(page.container.querySelector(".chat-task-result-body")).toBeNull();

        await act(async () => { head.click(); });
        expect(head.getAttribute("aria-expanded")).toBe("true");
        expect(section.classList.contains("is-settled")).toBe(false);
        expect(page.container.querySelector(".chat-task-result-preview")).toBeNull();

        // Full command header shown for long clipped command
        expect(page.container.querySelector(".chat-task-result-cmd")?.textContent).toContain(longCmd);
        // Command output uses monospace pre.chat-tool-io (NOT Markdown) with clickable file path
        const pre = page.container.querySelector<HTMLPreElement>("pre.chat-tool-io.chat-task-result-output")!;
        expect(pre).not.toBeNull();
        expect(pre.textContent).toContain("**not markdown**");
        expect(page.container.querySelector(".chat-task-result-body .markdown")).toBeNull();
        await act(async () => { pre.querySelector<HTMLButtonElement>(".markdown-file")!.click(); });
        expect(files).toEqual(["/work/src/app.ts"]);

        // Copy output button copies raw task.result
        const copyBtns = [...page.container.querySelectorAll<HTMLButtonElement>(".chat-task-result-copy")];
        const copyOutputBtn = copyBtns.find((btn) => btn.getAttribute("aria-label") === "Copy output")!;
        await act(async () => { copyOutputBtn.click(); });
        expect(copied).toHaveBeenCalledWith(task.result);

        // Collapsing unmounts body cleanly and restores settled state
        await act(async () => { head.click(); });
        expect(head.getAttribute("aria-expanded")).toBe("false");
        expect(section.classList.contains("is-settled")).toBe(true);
        expect(page.container.querySelector(".chat-task-result-body")).toBeNull();
      } finally {
        copied.mockRestore();
      }
    });

    it("renders subagent tasks as Markdown when expanded and guards clicks when text is selected", async () => {
      const subagent = makeTask({
        id: "sub-1",
        title: "Explore codebase",
        agent: "explore",
        result: "<analysis>\nFound **two** issues\n</analysis>",
      });
      const turn: ConversationTurn = { role: "user", ts: "2026-01-01T12:00:00Z", parts: [{ kind: "task_result", tasks: [subagent] }] };
      await page.render(createElement(ChatRowMemoryContext.Provider, {
        value: memory,
        children: createElement(SettingsProvider, {
          children: createElement(Turn, { paneId: "w1:p1", turn, rowKey: "turn:sub", live: false, waiting: false, showThinking: false }),
        }),
      }));

      const head = page.container.querySelector<HTMLButtonElement>(".chat-task-result-head")!;
      const selectionSpy = spyOn(window, "getSelection").mockImplementation(() => ({ isCollapsed: false } as unknown as Selection));
      try {
        await act(async () => { head.click(); });
        expect(head.getAttribute("aria-expanded")).toBe("false");
        // Pointerdown sees active selection, then browser collapses selection before click fires
        await act(async () => { head.dispatchEvent(new page.window.Event("pointerdown", { bubbles: true }) as unknown as Event); });
        selectionSpy.mockImplementation(() => ({ isCollapsed: true } as unknown as Selection));
        await act(async () => { head.click(); });
        expect(head.getAttribute("aria-expanded")).toBe("false");
      } finally {
        selectionSpy.mockRestore();
      }

      await act(async () => { head.click(); });
      expect(head.getAttribute("aria-expanded")).toBe("true");
      expect([...page.container.querySelectorAll(".chat-task-result-body .markdown strong")].map((node) => node.textContent)).toEqual(["Analysis", "two"]);
      expect(page.container.querySelector("pre.chat-task-result-output")).toBeNull();
    });

    it("expands and copies notices and teammate messages cleanly", async () => {
      const copied = spyOn(clipboard, "copyText").mockImplementation(() => Promise.resolve(true));
      try {
        const noticeTurn: ConversationTurn = {
          role: "user", ts: "2026-01-01T12:00:00Z",
          parts: [{ kind: "notice", source: "async-result", text: "Job finished\nSee /work/log.txt" }],
        };
        await page.render(createElement(ChatRowMemoryContext.Provider, {
          value: memory,
          children: createElement(SettingsProvider, {
            children: createElement(Turn, { paneId: "w1:p1", turn: noticeTurn, rowKey: "turn:notice", live: false, waiting: false, showThinking: false }),
          }),
        }));
        const noticeHead = page.container.querySelector<HTMLButtonElement>(".chat-notice .chat-task-result-head")!;
        expect(noticeHead.getAttribute("aria-expanded")).toBe("false");
        await act(async () => { noticeHead.click(); });
        expect(noticeHead.getAttribute("aria-expanded")).toBe("true");
        await act(async () => { page.container.querySelector<HTMLButtonElement>(".chat-notice .chat-task-result-copy")!.click(); });
        expect(copied).toHaveBeenCalledWith("Job finished\nSee /work/log.txt");

        const teammateTurn: ConversationTurn = {
          role: "user", ts: "2026-01-01T12:00:00Z",
          parts: [text('<teammate-message teammate_id="verifier" summary="All checks pass">Verified **everything**.</teammate-message>')],
        };
        await page.render(createElement(ChatRowMemoryContext.Provider, {
          value: memory,
          children: createElement(SettingsProvider, {
            children: createElement(Turn, { paneId: "w1:p1", turn: teammateTurn, rowKey: "turn:mate", live: false, waiting: false, showThinking: false }),
          }),
        }));
        const mateHead = page.container.querySelector<HTMLButtonElement>(".chat-teammate-message .chat-task-result-head")!;
        expect(mateHead.getAttribute("aria-expanded")).toBe("false");
        await act(async () => { mateHead.click(); });
        expect(mateHead.getAttribute("aria-expanded")).toBe("true");
        expect(page.container.querySelector(".chat-teammate-message .markdown strong")?.textContent).toBe("everything");
        await act(async () => { page.container.querySelector<HTMLButtonElement>(".chat-teammate-message .chat-task-result-copy")!.click(); });
        expect(copied).toHaveBeenCalledWith("Verified **everything**.");
      } finally {
        copied.mockRestore();
      }
    });

    it("notifies the timeline disclosure listener when task, notice, and teammate rows actually expand or collapse", async () => {
      const events: boolean[] = [];
      const onDisclosure = (event: Event): void => {
        const opening = (event as CustomEvent<{ opening?: boolean }>).detail?.opening;
        if (typeof opening === "boolean") events.push(opening);
      };
      page.container.addEventListener(CHAT_DISCLOSURE_EVENT, onDisclosure);
      try {
        const cases: { key: string; turn: ConversationTurn }[] = [
          {
            key: "turn:task-open",
            turn: { role: "user", ts: "2026-01-01T12:00:00Z", parts: [{ kind: "task_result", tasks: [makeTask({ id: "t-open", result: "long output" })] }] },
          },
          {
            key: "turn:notice-open",
            turn: { role: "user", ts: "2026-01-01T12:00:00Z", parts: [{ kind: "notice", source: "async-result", text: "Finished\nLine 2" }] },
          },
          {
            key: "turn:mate-open",
            turn: { role: "user", ts: "2026-01-01T12:00:00Z", parts: [text('<teammate-message teammate_id="qa" summary="Done">Output line</teammate-message>')] },
          },
        ];

        for (const item of cases) {
          events.length = 0;
          await page.render(createElement(ChatRowMemoryContext.Provider, {
            value: memory,
            children: createElement(SettingsProvider, {
              children: createElement(Turn, { paneId: "w1:p1", turn: item.turn, rowKey: item.key, live: false, waiting: false, showThinking: false }),
            }),
          }));
          const head = page.container.querySelector<HTMLButtonElement>(".chat-task-result-head")!;
          const selectionSpy = spyOn(window, "getSelection").mockImplementation(() => ({ isCollapsed: false } as unknown as Selection));
          try {
            await act(async () => { head.click(); });
          } finally {
            selectionSpy.mockRestore();
          }
          expect(events).toEqual([]);

          await act(async () => { head.click(); });
          expect(events).toEqual([true]);

          await act(async () => { head.click(); });
          expect(events).toEqual([true, false]);
        }
      } finally {
        page.container.removeEventListener(CHAT_DISCLOSURE_EVENT, onDisclosure);
      }
    });
  });
});

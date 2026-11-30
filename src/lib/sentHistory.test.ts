import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { clearSentHistory, foldTyped, noteSentLine, noteTyped, rememberSent, SENT_HISTORY_LINE_MAX, SENT_HISTORY_MAX, SENT_HISTORY_STORAGE_KEY, sentHistory, setSentHistoryRecording, subscribeSentHistory, type TypedLine } from "./sentHistory.ts";

const fresh: TypedLine = { text: "", known: true };
const typeAll = (chunks: string[], secret = false): string[] => {
  let line = fresh;
  const ended: string[] = [];
  for (const chunk of chunks) {
    const folded = foldTyped(line, chunk, secret);
    line = folded.line;
    ended.push(...folded.ended);
  }
  return ended;
};

let records: Map<string, string>;
beforeEach(() => {
  records = new Map();
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => records.set(key, value),
    removeItem: (key: string) => records.delete(key),
  } } });
  setSentHistoryRecording(true);
});
afterEach(() => { Reflect.deleteProperty(globalThis, "window"); });

describe("sent history", () => {
  it("keeps lines newest first, once each, per PC", () => {
    rememberSent("pc-a", "ls");
    rememberSent("pc-a", "git status");
    rememberSent("pc-a", "ls  ");
    rememberSent("pc-b", "make");
    expect(sentHistory("pc-a")).toEqual(["ls", "git status"]);
    expect(sentHistory("pc-b")).toEqual(["make"]);
  });

  it(`keeps at most ${SENT_HISTORY_MAX} lines a PC, dropping the oldest`, () => {
    for (let index = 0; index < SENT_HISTORY_MAX + 5; index += 1) rememberSent("pc", `echo ${index}`);
    const lines = sentHistory("pc");
    expect(lines).toHaveLength(SENT_HISTORY_MAX);
    expect(lines[0]).toBe(`echo ${SENT_HISTORY_MAX + 4}`);
    expect(lines.at(-1)).toBe("echo 5");
  });

  it("never keeps a blank line, one starting with a space, an over-long one, or one shaped like an API key", () => {
    rememberSent("pc", "   ");
    rememberSent("pc", " export SECRET=hunter2");
    rememberSent("pc", "x".repeat(SENT_HISTORY_LINE_MAX + 1));
    rememberSent("pc", "export OPENAI_API_KEY=sk-proj-Abc123Def456Ghi789Jkl012Mno345");
    expect(sentHistory("pc")).toEqual([]);
  });

  it("keeps nothing while the key bar has no History key", () => {
    setSentHistoryRecording(false);
    rememberSent("pc", "ls");
    noteSentLine("pc", "pc:w1:p1", "pwd");
    expect(sentHistory("pc")).toEqual([]);
  });

  it("clears one PC's lines and leaves the others", () => {
    rememberSent("pc-a", "ls");
    rememberSent("pc-b", "make");
    let told = 0;
    const stop = subscribeSentHistory(() => { told += 1; });
    clearSentHistory("pc-a");
    stop();
    expect(told).toBe(1);
    expect(sentHistory("pc-a")).toEqual([]);
    expect(sentHistory("pc-b")).toEqual(["make"]);
  });

  it("reads back what another tab wrote, and ignores a malformed record", () => {
    rememberSent("pc", "old");
    const before = sentHistory("pc");
    expect(sentHistory("pc")).toBe(before);
    records.set(SENT_HISTORY_STORAGE_KEY, JSON.stringify([{ machine: "pc", lines: ["ls", 3, "ls", "pwd"] }, { machine: 5 }]));
    expect(sentHistory("pc")).toEqual(["ls", "pwd"]);
    records.set(SENT_HISTORY_STORAGE_KEY, "{not json");
    expect(sentHistory("pc")).toEqual([]);
  });
});

describe("a line typed straight into the terminal", () => {
  it("is kept when Enter sends it, with Backspace, Ctrl+W and an IME commit applied", () => {
    expect(typeAll(["g", "i", "t", " ", "s", "t", "x", "\x7f", "\r"])).toEqual(["git st"]);
    expect(typeAll(["rm -rf build", "\x17", "dist\r"])).toEqual(["rm -rf dist"]);
    expect(typeAll(["echo ", "한글", "\r"])).toEqual(["echo 한글"]);
    expect(typeAll(["\x1b[200~npm test\x1b[201~", "\r"])).toEqual(["npm test"]);
  });

  it("is let go when an arrow, Tab or a multi-line paste may have changed it, until a fresh line", () => {
    expect(typeAll(["git ch", "\t", "\r"])).toEqual([]);
    expect(typeAll(["\x1b[A", "\r"])).toEqual([]);
    expect(typeAll(["\x1b[200~a\nb\x1b[201~", "\r"])).toEqual([]);
    expect(typeAll(["\x1b[A", "\r", "ls\r"])).toEqual(["ls"]);
    expect(typeAll(["\x1b[A", "\x15", "pwd\r"])).toEqual(["pwd"]);
    expect(typeAll(["oops", "\x03", "make\r"])).toEqual(["make"]);
  });

  it("is never kept while a password prompt shows, and the next line is", () => {
    expect(typeAll(["hunter2", "\r"], true)).toEqual([]);
    let line = foldTyped(fresh, "hunter2", true).line;
    line = foldTyped(line, "\r", true).line;
    expect(foldTyped(line, "ls\r", false).ended).toEqual(["ls"]);
  });

  it("goes to the PC's history from the typing path and the input line", () => {
    const shown = (): boolean => true;
    noteTyped("pc", "pc:w1:p1", "make test", false, shown);
    noteTyped("pc", "pc:w1:p1", "\r", false, shown);
    noteTyped("pc", "pc:w1:p2", "secret", true, shown);
    noteTyped("pc", "pc:w1:p2", "\r", true, shown);
    noteTyped("pc", "pc:w1:p3", "half typ", false, shown);
    noteSentLine("pc", "pc:w1:p3", "from the line");
    noteTyped("pc", "pc:w1:p3", "\r", false, shown);
    expect(sentHistory("pc")).toEqual(["from the line", "make test"]);
  });

  it("keeps a typed line only when the terminal echoes it, so a password at a prompt not recognised is not kept", () => {
    // `su` in a Korean locale asks `암호:`, which the masked-prompt check does not know: typing is not secret
    const screen = { line: "암호: " };
    const shown = (line: string): boolean => screen.line.includes(line);
    noteTyped("pc", "pc:w1:p1", "hunter2", false, shown);
    noteTyped("pc", "pc:w1:p1", "\r", false, shown);
    screen.line = "$ git status";
    noteTyped("pc", "pc:w1:p1", "git status", false, shown);
    noteTyped("pc", "pc:w1:p1", "\r", false, shown);
    expect(sentHistory("pc")).toEqual(["git status"]);
  });
});

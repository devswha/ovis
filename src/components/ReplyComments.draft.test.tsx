import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { act, useRef } from "react";
import { openPage, type Page } from "../lib/page.fixture.ts";
import { replyComments } from "../lib/replyComments.ts";
import { SettingsProvider } from "../lib/settings.ts";
import { ReplyCommentAction } from "./ReplyComments.tsx";

const KEY = "ovis:reply-comments:test-pane";
const QUOTE = "the quoted words";
const OTHER_QUOTE = "another sentence";
const DRAFT_KEY = `ovis:reply-comment-draft:${KEY}\n${QUOTE}`;
const OTHER_DRAFT_KEY = `ovis:reply-comment-draft:${KEY}\n${OTHER_QUOTE}`;

/** One split slot showing the pane's chat: its own scroller and its own comment layer. */
function Slot({ name }: { name: string }) {
  const scroller = useRef<HTMLDivElement>(null);
  return <div data-slot={name}>
    <div ref={scroller}><div className="chat-turn-agent"><div className="markdown"><p data-quote="primary">{QUOTE}</p><p data-quote="other">{OTHER_QUOTE}</p></div></div></div>
    <ReplyCommentAction scroller={scroller} storageKey={KEY} paneKey={null} />
  </div>;
}

describe("reply comment drafts in two split slots of one pane", () => {
  let page: Page;
  const saved = new Map<string, PropertyDescriptor | undefined>();
  beforeEach(() => {
    page = openPage("http://ovis.test/");
    for (const key of ["localStorage", "sessionStorage", "HTMLElement", "Element", "Node", "Text", "NodeFilter", "getSelection", "matchMedia", "requestAnimationFrame"] as const) {
      saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, { configurable: true, value: (page.window as unknown as Record<string, unknown>)[key] });
    }
  });
  afterEach(async () => {
    // the pane's comment store outlives the page
    replyComments.clear(KEY);
    try {
      await page.close();
    } finally {
      for (const [key, descriptor] of saved) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
    }
  });

  const slot = (name: string): Element => document.querySelector(`[data-slot="${name}"]`)!;
  const openForm = async (name: string, which: "primary" | "other" = "primary") => {
    const words = slot(name).querySelector(`.markdown p[data-quote="${which}"]`)!;
    const range = document.createRange();
    range.selectNodeContents(words);
    await act(async () => {
      const selection = getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      document.dispatchEvent(new page.window.Event("selectionchange") as unknown as Event);
    });
    const offer = slot(name).querySelector<HTMLButtonElement>(".reply-comment-offer");
    if (offer === null) throw new Error(`no Comment offer in slot ${name}`);
    await act(async () => { offer.click(); });
    return slot(name).querySelector<HTMLTextAreaElement>(".reply-comment-field")!;
  };
  const press = async (name: string, label: string) => {
    const button = [...slot(name).querySelectorAll<HTMLButtonElement>(".reply-comment-actions button")].find((b) => b.textContent === label)!;
    await act(async () => { button.click(); });
  };

  it("closing the older form keeps the edits made in the other slot (#3466 item 1)", async () => {
    await page.render(<SettingsProvider><Slot name="a" /><Slot name="b" /></SettingsProvider>);
    await page.type(await openForm("a"), "first");
    const b = await openForm("b");
    expect(b.value).toBe("first");
    await page.type(b, "first, then more");
    await press("a", "Cancel");
    expect(localStorage.getItem(DRAFT_KEY)).toBe("first, then more");
  });

  it("saving in one slot closes and clears another still-open split form for the same quote (#3466 item 2)", async () => {
    await page.render(<SettingsProvider><Slot name="a" /><Slot name="b" /></SettingsProvider>);
    await page.type(await openForm("a"), "duplicate comment");
    const b = await openForm("b");
    expect(b.value).toBe("duplicate comment");
    await press("a", "Save");
    expect(replyComments.read(KEY).map((c) => c.comment)).toEqual(["duplicate comment"]);
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    // the other slot's form closed so typing there cannot re-write a stale draft or save a duplicate
    expect(slot("b").querySelectorAll(".reply-comment-field").length).toBe(0);
    expect((await openForm("a")).value).toBe("");
    expect((await openForm("b")).value).toBe("");
  });

  it("saving one quote leaves a still-open split form for a different quote untouched (#3466 item 2)", async () => {
    await page.render(<SettingsProvider><Slot name="a" /><Slot name="b" /></SettingsProvider>);
    await page.type(await openForm("a", "primary"), "first comment");
    await page.type(await openForm("b", "other"), "second draft");
    await press("a", "Save");
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(localStorage.getItem(OTHER_DRAFT_KEY)).toBe("second draft");
    const otherField = slot("b").querySelector<HTMLTextAreaElement>(".reply-comment-field");
    expect(otherField !== null).toBe(true);
    expect(otherField!.value).toBe("second draft");
  });

  it("saving in another window clears a closed draft and closes an open form via storage events (#3466 item 2)", async () => {
    await page.render(<SettingsProvider><Slot name="a" /></SettingsProvider>);
    const field = await openForm("a");
    await page.type(field, "cross-window draft");
    expect(localStorage.getItem(DRAFT_KEY)).toBe("cross-window draft");

    // Simulate another browser window saving this comment to shared localStorage and removing the draft.
    const savedList = JSON.stringify([{ id: "other-win-1", quote: QUOTE, comment: "cross-window draft" }]);
    localStorage.setItem(KEY, savedList);
    localStorage.removeItem(DRAFT_KEY);
    await act(async () => {
      page.window.dispatchEvent(new page.window.StorageEvent("storage", { key: KEY, newValue: savedList }));
      page.window.dispatchEvent(new page.window.StorageEvent("storage", { key: DRAFT_KEY, oldValue: "cross-window draft" }));
    });

    // The open form in this window closed and reopening starts empty.
    expect(slot("a").querySelectorAll(".reply-comment-field").length).toBe(0);
    expect((await openForm("a")).value).toBe("");
  });

  it("saving in another window clears a draft previously closed in this window (#3466 item 2)", async () => {
    await page.render(<SettingsProvider><Slot name="a" /></SettingsProvider>);
    await page.type(await openForm("a"), "closed draft");
    await press("a", "Cancel");
    expect(localStorage.getItem(DRAFT_KEY)).toBe("closed draft");

    // Another window saves and clears the shared draft while this window's form is closed.
    localStorage.removeItem(DRAFT_KEY);
    expect((await openForm("a")).value).toBe("");
  });

  it("a draft cleared in another window empties this window's form when nothing was typed in it (#3466 item 2)", async () => {
    await page.render(<SettingsProvider><Slot name="a" /></SettingsProvider>);
    // the draft another window's form holds, which this window's form only shows
    localStorage.setItem(DRAFT_KEY, "a draft typed in another window");
    const field = await openForm("a");
    expect(field.value).toBe("a draft typed in another window");
    localStorage.removeItem(DRAFT_KEY);
    await act(async () => {
      page.window.dispatchEvent(new page.window.StorageEvent("storage", { key: DRAFT_KEY, oldValue: "a draft typed in another window" }));
    });
    expect(slot("a").querySelector<HTMLTextAreaElement>(".reply-comment-field")?.value).toBe("");
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it("a draft cleared in another window leaves the words typed in this window's form (#3466 item 2)", async () => {
    await page.render(<SettingsProvider><Slot name="a" /></SettingsProvider>);
    await page.type(await openForm("a"), "in-progress draft");
    // another window's form, which showed these words, is emptied: the shared draft goes, and no comment was saved
    localStorage.removeItem(DRAFT_KEY);
    await act(async () => {
      page.window.dispatchEvent(new page.window.StorageEvent("storage", { key: DRAFT_KEY, oldValue: "in-progress draft" }));
    });
    expect(slot("a").querySelector<HTMLTextAreaElement>(".reply-comment-field")?.value).toBe("in-progress draft");
    expect(localStorage.getItem(DRAFT_KEY)).toBe("in-progress draft");
  });

  it("saving in one slot leaves the other slot's form open when other words were typed in it (#3466 item 2)", async () => {
    await page.render(<SettingsProvider><Slot name="a" /><Slot name="b" /></SettingsProvider>);
    const a = await openForm("a");
    const b = await openForm("b");
    await page.type(a, "the first comment");
    await page.type(b, "another comment on the same words");
    await press("a", "Save");
    expect(replyComments.read(KEY).map((c) => c.comment)).toEqual(["the first comment"]);
    expect(slot("b").querySelector<HTMLTextAreaElement>(".reply-comment-field")?.value).toBe("another comment on the same words");
    expect(localStorage.getItem(DRAFT_KEY)).toBe("another comment on the same words");
  });

  it("saving in one slot leaves the other words a form in the other slot put away (#3466 item 2)", async () => {
    await page.render(<SettingsProvider><Slot name="a" /><Slot name="b" /></SettingsProvider>);
    await page.type(await openForm("a"), "the first comment");
    await page.type(await openForm("b"), "other words, put away for later");
    await press("b", "Cancel");
    await press("a", "Save");
    expect(replyComments.read(KEY).map((c) => c.comment)).toEqual(["the first comment"]);
    expect((await openForm("b")).value).toBe("other words, put away for later");
  });

  it("a comment another window saved leaves this window's form open when other words were typed in it (#3466 item 2)", async () => {
    await page.render(<SettingsProvider><Slot name="a" /></SettingsProvider>);
    const field = await openForm("a");
    localStorage.setItem(DRAFT_KEY, "the other window's comment");
    await act(async () => {
      page.window.dispatchEvent(new page.window.StorageEvent("storage", { key: DRAFT_KEY, newValue: "the other window's comment" }));
    });
    await page.type(field, "words typed in this window");
    // the other window saves its own words: the list takes them, and the shared draft, this window's by now, goes
    const savedList = JSON.stringify([{ id: "other-win-2", quote: QUOTE, comment: "the other window's comment" }]);
    localStorage.setItem(KEY, savedList);
    localStorage.removeItem(DRAFT_KEY);
    await act(async () => {
      page.window.dispatchEvent(new page.window.StorageEvent("storage", { key: KEY, newValue: savedList }));
      page.window.dispatchEvent(new page.window.StorageEvent("storage", { key: DRAFT_KEY, oldValue: "words typed in this window" }));
    });
    expect(slot("a").querySelector<HTMLTextAreaElement>(".reply-comment-field")?.value).toBe("words typed in this window");
    expect(localStorage.getItem(DRAFT_KEY)).toBe("words typed in this window");
  });

  it("words typed over a draft another window left stay when that window saves its own (#3466 item 2)", async () => {
    await page.render(<SettingsProvider><Slot name="a" /></SettingsProvider>);
    // another window's form holds the draft this window's form opens with
    localStorage.setItem(DRAFT_KEY, "the other window's comment");
    const field = await openForm("a");
    expect(field.value).toBe("the other window's comment");
    await page.type(field, "words typed in this window");
    const savedList = JSON.stringify([{ id: "other-win-3", quote: QUOTE, comment: "the other window's comment" }]);
    localStorage.setItem(KEY, savedList);
    localStorage.removeItem(DRAFT_KEY);
    await act(async () => {
      page.window.dispatchEvent(new page.window.StorageEvent("storage", { key: KEY, newValue: savedList }));
      page.window.dispatchEvent(new page.window.StorageEvent("storage", { key: DRAFT_KEY, oldValue: "words typed in this window" }));
    });
    expect(slot("a").querySelector<HTMLTextAreaElement>(".reply-comment-field")?.value).toBe("words typed in this window");
  });
});

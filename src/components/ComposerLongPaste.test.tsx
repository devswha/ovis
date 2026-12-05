import { afterEach, beforeEach, expect, it, mock, spyOn } from "bun:test";
import { act } from "react";
import { openPage, type Page } from "../lib/page.fixture.ts";
import { Composer, type ComposerProps } from "./Composer.tsx";
import * as settingsModule from "../lib/settings.ts";
import * as commandsModule from "../lib/usePaneCommands.ts";
import * as usageModule from "../lib/usage.ts";
import * as voiceModule from "./VoiceInput.tsx";
import * as facesModule from "../lib/fontFaces.ts";
import { composerDrafts } from "../lib/composerDraft.ts";
import { paneLifetimes } from "../lib/paneLifetime.ts";

const pane = "long-paste-pane";
const draftKey = `ovis:composer-draft:${pane}`;
let page: Page;
const frameGlobals = ["requestAnimationFrame", "cancelAnimationFrame", "ResizeObserver"] as const;
const saved = new Map<string, PropertyDescriptor | undefined>();

beforeEach(() => {
  page = openPage("https://ovis.test/");
  for (const key of frameGlobals) saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, "requestAnimationFrame", { configurable: true, value: () => 1 });
  Object.defineProperty(globalThis, "cancelAnimationFrame", { configurable: true, value: () => {} });
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, value: page.window.ResizeObserver });
  const data = new Map<string, string>();
  spyOn(paneLifetimes.paneStorage, "getItem").mockImplementation((key) => data.get(key) ?? null);
  spyOn(paneLifetimes.paneStorage, "setItem").mockImplementation((key, value) => { data.set(key, value); });
  spyOn(paneLifetimes.paneStorage, "removeItem").mockImplementation((key) => { data.delete(key); });
  spyOn(settingsModule, "useSettings").mockImplementation(() => ({
    settings: { ...settingsModule.DEFAULT_SETTINGS, showUsage: false },
    resolvedLanguage: "en",
  }) as ReturnType<typeof settingsModule.useSettings>);
  spyOn(commandsModule, "usePaneCommands").mockReturnValue([]);
  spyOn(usageModule, "useUsage").mockReturnValue({ report: null } as ReturnType<typeof usageModule.useUsage>);
  spyOn(facesModule, "useFacesArrived").mockReturnValue(0);
  spyOn(voiceModule, "useDictation").mockReturnValue({ shown: false, voice: { state: "idle" }, forget() {} } as unknown as ReturnType<typeof voiceModule.useDictation>);
  composerDrafts.set(draftKey, "", "replace");
});

afterEach(async () => {
  await page.close();
  composerDrafts.set(draftKey, "", "replace");
  mock.restore();
  for (const [key, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  saved.clear();
});

function pasteEvent(text: string): Event {
  const event = new page.window.Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      items: [],
      getData: (type: string) => (type === "text" || type === "text/plain" ? text : ""),
    },
  });
  return event as unknown as Event;
}

it("attaches a long paste as a text file chip and restores inline text when 'Paste as text' is clicked", async () => {
  const uploaded: File[] = [];
  const base: ComposerProps = {
    paneId: pane,
    agent: "claude",
    agentStatus: "idle",
    connected: true,
    autoFocus: false,
    onSend: () => true,
    onAbort() {},
    onUploadImage: async (file) => {
      uploaded.push(file as File);
      return ".ovis/pasted-text-1.txt";
    },
  };
  await page.render(<Composer {...base} />);
  const box = page.one<HTMLTextAreaElement>('textarea[aria-label="Message"]');
  const longLog = Array.from({ length: 30 }, (_, index) => `ERROR line ${index + 1}: stack frame`).join("\n");

  await act(async () => {
    box.dispatchEvent(pasteEvent(longLog));
  });
  await act(async () => { await Promise.resolve(); });

  expect(uploaded).toHaveLength(1);
  expect(uploaded[0]!.name).toBe("pasted-text.txt");
  expect(uploaded[0]!.type.startsWith("text/plain")).toBe(true);
  expect(page.container.querySelector(".composer-attachments")?.textContent).toContain("pasted-text.txt");
  expect(page.container.querySelector(".composer-note.is-info")?.textContent).toContain("Attached 30 lines");

  const inlineBtn = page.one<HTMLButtonElement>(".composer-note-action");
  expect(inlineBtn.textContent).toBe("Paste as text");
  await act(async () => { inlineBtn.click(); });

  expect(page.container.querySelector(".composer-attachments")).toBeNull();
  expect(composerDrafts.read(draftKey).text).toBe(longLog);
});

it("leaves short pastes inline without creating an attachment", async () => {
  const uploaded: File[] = [];
  await page.render(
    <Composer
      paneId={pane}
      agent="claude"
      agentStatus="idle"
      connected={true}
      autoFocus={false}
      onSend={() => true}
      onAbort={() => {}}
      onUploadImage={async (file) => { uploaded.push(file as File); return ".ovis/file.txt"; }}
    />,
  );
  const box = page.one<HTMLTextAreaElement>('textarea[aria-label="Message"]');
  const event = pasteEvent("short snippet\nsecond line");
  await act(async () => { box.dispatchEvent(event); });
  expect(event.defaultPrevented).toBe(false);
  expect(uploaded).toHaveLength(0);
});

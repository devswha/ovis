import { expect, it } from "bun:test";
import { act, createElement } from "react";

import { Turn } from "../../components/ChatTurn.tsx";
import { ImageViewerContext } from "../../components/ChatWork.tsx";
import { SentWaitingList } from "../../components/SentWaiting.tsx";
import { imageMention } from "../../lib/compose.ts";
import { openPage } from "../../lib/page.fixture.ts";
import { WAITING_HINT_MS } from "../../lib/sentWaiting.ts";
import { loadSettings, SettingsProvider, useSettings, type Settings } from "../../lib/settings.ts";
import { storeSelection } from "../../lib/useSplitView.ts";
import { rememberImageChipsDefault } from "../settings/imageChips.ts";

it("keeps a fresh device on upstream's default after connecting and viewing a pane", async () => {
  const page = openPage();
  const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: page.window.localStorage });
  try {
    expect(loadSettings().typedImageChips).toBe(false);
    expect(page.window.localStorage.length).toBe(0);
    rememberImageChipsDefault();
    const entry = "../../lib/receiptResume.ts";
    const receipt: typeof import("../../lib/receiptResume.ts") = await import(`${entry}?fork-image-chips`);
    expect(receipt.receiptResumeId()).toBe(page.window.localStorage.getItem(receipt.RECEIPT_RESUME_STORAGE_KEY)!);
    storeSelection("local", "w1:p1");
    rememberImageChipsDefault();
    expect(loadSettings().typedImageChips).toBe(false);
    expect(page.window.localStorage.getItem("ovis:fork-settings")).toBeNull();
  } finally {
    if (storage) Object.defineProperty(globalThis, "localStorage", storage);
    else Reflect.deleteProperty(globalThis, "localStorage");
    await page.close();
  }
});

it.each(["saved settings", "only a previous connection", "only a pane kept by the open tab"])("keeps typed image chips with %s in sent and waiting messages", async (previous) => {
  const page = openPage();
  try {
    if (previous === "saved settings") page.window.localStorage.setItem("ovis:fork-settings", JSON.stringify({ chatMotion: false }));
    else if (previous === "only a previous connection") page.window.localStorage.setItem("ovis:pi-receipt-resume", "d8e53d4d-4819-4a3e-a049-ada6b5289c35");
    else {
      storeSelection("local", "w1:p1");
      page.window.localStorage.clear();
      expect(loadSettings().typedImageChips).toBe(true);
      expect(page.window.localStorage.length).toBe(0);
      rememberImageChipsDefault();
      page.window.sessionStorage.clear();
    }
    const typed = "/home/me/typed.png";
    const upload = "/work/.ovis/shot-20261202-080100-0a1b2c3e.png";
    const text = `Compare ${imageMention(typed)}with ${imageMention(upload)}`;
    const opened: (string | undefined)[] = [];
    let update!: (patch: Partial<Settings>) => void;
    function Messages() {
      update = useSettings().update;
      const now = Date.now();
      return <>
        <Turn paneId="w1:p1" turn={{ role: "user", ts: null, parts: [{ kind: "text", text }] }} rowKey="turn:1" live={false} waiting={false} showThinking={false} />
        <SentWaitingList sends={[{ id: 1, pane: "w1:p1", text, at: now, after: null }, { id: 2, pane: "w1:p1", text, at: now - WAITING_HINT_MS, after: null }]} />
      </>;
    }
    const mount = () => page.render(createElement(SettingsProvider, null, <ImageViewerContext.Provider value={(images, index) => { opened.push(images[index]?.name); }}><Messages /></ImageViewerContext.Provider>));
    const chips = () => [...page.container.querySelectorAll<HTMLButtonElement>(".markdown-image-chip")];
    const labels = () => chips().map((chip) => chip.textContent);
    await mount();
    expect(labels()).toEqual(["[Image #1]", "[Image #2]", "[Image #1]", "[Image #2]", "[Image #1]", "[Image #2]"]);
    await act(async () => { chips()[0]!.click(); chips()[3]!.click(); });
    expect(opened).toEqual([typed, upload]);
    const meta = [...page.container.querySelectorAll(".chat-turn-waiting .chat-turn-meta")];
    expect(meta.map((row) => row.querySelector(".chat-sent-late") !== null)).toEqual([false, true]);
    await act(async () => { update({ typedImageChips: false }); });
    expect(labels()).toEqual(["[Image #2]", "[Image #2]", "[Image #2]"]);
    await page.render(null);
    await mount();
    expect(labels()).toEqual(["[Image #2]", "[Image #2]", "[Image #2]"]);
  } finally {
    await page.close();
  }
});

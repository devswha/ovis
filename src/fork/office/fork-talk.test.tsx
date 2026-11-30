import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { act, useState } from "react";

import type { Machine } from "../../../shared/machines.ts";
import machinesFixture from "../../../site/demo/fixtures/machines.json";
import { AgentSidebar } from "../../components/AgentSidebar.tsx";
import { MachineSessionRegistry, type MachineSession } from "../../lib/machineSession.ts";
import { MachineSessionsProvider } from "../../lib/machineSessionContext.tsx";
import { openPage, type Page } from "../../lib/page.fixture.ts";
import { paneLifetimes } from "../../lib/paneLifetime.ts";
import { paneStorageId } from "../../../shared/machines.ts";
import { SettingsProvider } from "../../lib/settings.ts";
import type { VoiceInput, VoiceInputOptions, VoiceState, VoiceText } from "../../lib/voice.ts";
import { useTalkMode, type Talk, type TalkTarget } from "./talk.tsx";

const machines: Machine[] = JSON.parse(JSON.stringify(machinesFixture.machines));
let page: Page;
const descriptors = new Map<string, PropertyDescriptor | undefined>();

beforeEach(() => {
  page = openPage();
  for (const [key, value] of Object.entries({ HTMLElement: page.window.HTMLElement, Element: page.window.Element, Node: page.window.Node, Event: page.window.Event, KeyboardEvent: page.window.KeyboardEvent, ResizeObserver: page.window.ResizeObserver, localStorage: page.window.localStorage })) {
    descriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  Object.assign(page.window, { requestAnimationFrame: () => 1, cancelAnimationFrame() {} });
});

afterEach(async () => {
  await page.close();
  for (const [key, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  descriptors.clear();
});

const toggle = () => document.querySelector<HTMLButtonElement>(".fork-office-talk-toggle");

async function office(fork: Record<string, unknown>, onSelect: (machineId: string, paneId: string) => void = () => {}) {
  localStorage.setItem("ovis:fork-settings", JSON.stringify(fork));
  await page.render(null);
  await page.render(<SettingsProvider>
    <AgentSidebar machines={machines} selectedMachineId="local" selectedPaneId="w1C:p1" stateWord={(machine) => machine.state} onSelect={onSelect} />
  </SettingsProvider>);
}

describe("the pixel office's talk mode", () => {
  it("is offered only with the Pixel office and Read aloud both on", async () => {
    await office({ agentsView: "office" });
    expect(toggle()).toBeNull();
    await office({ readAloud: true });
    expect(toggle()).toBeNull();
    await office({ agentsView: "office", readAloud: true });
    expect(toggle()?.getAttribute("aria-label")).toBe("Talk mode");
  });

  it("lays the office over the screen from its corner button, its desks talk instead of opening, and Escape brings it back", async () => {
    const opened: string[] = [];
    await office({ agentsView: "office", readAloud: true }, (_, paneId) => opened.push(paneId));
    await act(async () => toggle()!.click());
    expect(document.querySelector(".fork-office.is-talking")?.parentElement).toBe(document.body);
    await act(async () => document.querySelector<HTMLButtonElement>(".fork-office.is-talking .fork-office-seat:not(:disabled)")!.click());
    expect(opened).toEqual([]);
    expect(document.querySelector(".fork-office-talk-note")?.textContent).toBe("Turn on Voice input in Settings");
    expect(toggle()?.getAttribute("aria-label")).toBe("Leave talk mode");
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(document.querySelector(".fork-office.is-talking")).toBeNull();
    expect(page.container.querySelector(".fork-office")).not.toBeNull();
    // the keyboard comes back to the button drawn again in the sidebar, not to the page's top
    expect(document.activeElement).toBe(toggle());
  });

  it("on a phone closes the drawer it was opened from, and covers the screen as a modal the drawer's swipe leaves alone", async () => {
    localStorage.setItem("ovis:fork-settings", JSON.stringify({ agentsView: "office", readAloud: true }));
    page.window.innerWidth = 390;
    // App.tsx's phone drawer: open, with its own close control
    function Drawer() {
      const [open, setOpen] = useState(true);
      return <><button type="button" id="drawer-toggle">Open workspace list</button><aside id="workspace-drawer" className={`sidebar${open ? " is-open" : ""}`} role={open ? "dialog" : undefined} aria-modal={open ? true : undefined}>
        {open && <button type="button" className="drawer-close" onClick={() => setOpen(false)}>Close workspace list</button>}
        <AgentSidebar machines={machines} selectedMachineId="local" selectedPaneId="w1C:p1" stateWord={(machine) => machine.state} onSelect={() => {}} />
      </aside></>;
    }
    await page.render(<SettingsProvider><Drawer /></SettingsProvider>);
    await act(async () => toggle()!.click());
    const overlay = document.querySelector<HTMLElement>(".fork-office.is-talking")!;
    expect(overlay.parentElement).toBe(document.body);
    expect(overlay.closest(".sidebar")).toBeNull();
    expect(overlay.getAttribute("role")).toBe("dialog");
    expect(overlay.getAttribute("aria-modal")).toBe("true");
    expect(overlay.getAttribute("aria-label")).toBe("Pixel office");
    expect(document.activeElement).toBe(overlay);
    expect(document.getElementById("workspace-drawer")?.classList.contains("is-open")).toBe(false);
    // Tab and Shift+Tab go round the office, never out to the header's toggle that would open the drawer again
    for (const shiftKey of [false, true]) {
      const tab = new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true });
      await act(async () => { document.activeElement!.dispatchEvent(tab); });
      expect(tab.defaultPrevented).toBe(true);
      expect(overlay.contains(document.activeElement)).toBe(true);
    }
    await act(async () => toggle()!.click());
    expect(document.querySelector(".fork-office.is-talking")).toBeNull();
    expect(document.querySelector(".sidebar .fork-office")?.getAttribute("aria-modal")).toBeNull();
    // the office is back in the closed drawer: the keyboard goes to the header's toggle that opens it
    expect(document.activeElement?.id).toBe("drawer-toggle");
  });
});

describe("talking to a desk", () => {
  let calls: string[];
  let heard: ((result: VoiceText) => void) | undefined;
  let sent: string[][];
  let connected: boolean;
  function useFakeVoice(options: VoiceInputOptions): VoiceInput {
    const [state, setState] = useState<VoiceState>("idle");
    heard = options.onText;
    return {
      available: options.enabled, unavailableReason: options.enabled ? null : "disabled", engine: "server", state, elapsedMs: 0, silent: false, error: null,
      press: () => { calls.push("press"); setState("recording"); },
      finish: () => { calls.push("finish"); setState("transcribing"); },
      cancel: () => { calls.push("cancel"); setState("idle"); },
      release() {}, bindBars() {}, bindRing() {}, bindMeter() {},
    };
  }
  let talk: Talk;
  function Harness() {
    talk = useTalkMode(true, null, useFakeVoice);
    return null;
  }
  const a: TalkTarget = { key: "pc:a", machineId: "pc", paneId: "a" }, b: TalkTarget = { key: "pc:b", machineId: "pc", paneId: "b" };

  beforeEach(async () => {
    calls = [];
    sent = [];
    connected = true;
    localStorage.setItem("ovis:fork-settings", JSON.stringify({ readAloud: true }));
    localStorage.setItem("ovis:settings", JSON.stringify({ voiceInput: "on" }));
    const sessions = new MachineSessionRegistry((machineId) => ({ socket: { submit: (paneId: string, text: string) => { if (!connected) return null; sent.push([machineId, paneId, text]); return Promise.resolve({ ok: true }); } } }) as unknown as MachineSession);
    await page.render(<SettingsProvider><MachineSessionsProvider machineIds={["pc"]} sessions={sessions}><Harness /></MachineSessionsProvider></SettingsProvider>);
    await act(async () => talk.setOpen(true));
  });

  it("listens on a tap and sends the words to that pane on the second", async () => {
    expect(talk.note).toBe("Tap a desk to talk");
    await act(async () => talk.tap(a));
    expect(talk.listening).toBe("pc:a");
    await act(async () => talk.tap(a));
    expect(calls.slice(-2)).toEqual(["press", "finish"]);
    await act(async () => heard!({ text: "  run the\n tests ", phase: "raw", take: 1 }));
    expect(sent).toEqual([["pc", "a", "run the tests"]]);
    expect(talk.heard).toEqual({ key: "pc:a", text: "run the tests" });
  });

  it("switches to another desk, dropping the first recording", async () => {
    await act(async () => talk.tap(a));
    await act(async () => talk.tap(b));
    expect(calls.slice(-3)).toEqual(["press", "cancel", "press"]);
    expect(talk.listening).toBe("pc:b");
    await act(async () => talk.tap(b));
    await act(async () => heard!({ text: "hello", phase: "raw", take: 2 }));
    expect(sent).toEqual([["pc", "b", "hello"]]);
  });

  it("keeps words a recording finished by itself (page hidden, time limit) unsent until Send", async () => {
    await act(async () => talk.tap(a));
    await act(async () => heard!({ text: "half a thought", phase: "raw", take: 1 }));
    expect(sent).toEqual([]);
    expect(talk.unsent).toEqual({ to: a, text: "half a thought" });
    await act(async () => talk.sendUnsent());
    expect(sent).toEqual([["pc", "a", "half a thought"]]);
    expect(talk.unsent).toBeNull();
  });

  it("keeps the words while the pane holds input from a disconnect, and while the PC is away", async () => {
    const held = `ovis:terminal-draft:${paneStorageId("pc", "a")}`;
    paneLifetimes.paneStorage.setItem(held, JSON.stringify({ text: "git push", at: Date.now() }));
    await act(async () => talk.tap(a));
    await act(async () => talk.tap(a));
    await act(async () => heard!({ text: "deploy it", phase: "raw", take: 1 }));
    expect(sent).toEqual([]);
    expect(talk.unsent).toEqual({ to: a, text: "deploy it" });
    expect(talk.note).toBe("Not sent: send or discard the held input first.");
    paneLifetimes.paneStorage.removeItem(held);
    connected = false;
    await act(async () => talk.sendUnsent());
    expect(sent).toEqual([]);
    expect(talk.unsent).toEqual({ to: a, text: "deploy it" });
    expect(talk.note).toBe("Not sent: this PC is not connected.");
    await act(async () => talk.discardUnsent());
    expect(talk.unsent).toBeNull();
  });

  it("tells why when Voice input is off", async () => {
    localStorage.setItem("ovis:settings", JSON.stringify({ voiceInput: "off" }));
    await page.render(null);
    await page.render(<SettingsProvider><Harness /></SettingsProvider>);
    await act(async () => talk.setOpen(true));
    expect(talk.note).toBe("Turn on Voice input in Settings");
    await act(async () => talk.tap(a));
    expect(talk.listening).toBeNull();
  });

  it("drops the take when it closes", async () => {
    await act(async () => talk.tap(a));
    await act(async () => talk.setOpen(false));
    expect(calls.slice(-2)).toEqual(["press", "cancel"]);
    expect(talk.listening).toBeNull();
  });
});

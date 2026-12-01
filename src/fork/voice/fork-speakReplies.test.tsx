import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { Volume2, VolumeX } from "lucide-react";
import type { Machine } from "../../../shared/machines.ts";
import type { Translate } from "../../lib/i18n.ts";
import { openPage, type Page } from "../../lib/page.fixture.ts";
import { SettingsProvider, type Settings } from "../../lib/settings.ts";
import type { ConversationPart } from "../../../shared/protocol.ts";
import { forkSpeakRepliesItem, replyToSpeak, talkTo, useSpeakReplies } from "./speakReplies.tsx";
import { stopSpeech } from "./speech.ts";
import { fakeBuffer, silentWav } from "./speech.fixture.ts";

const t = ((key: string) => key) as Translate;

describe("Speak replies menu item", () => {
  const settings = (readAloud: boolean, speakingAgents: string[] = []) => ({ readAloud, speakingAgents });

  it("is offered only while Read aloud is on", () => {
    expect(forkSpeakRepliesItem("pc:a", settings(false), () => {}, t)).toEqual([]);
    expect(forkSpeakRepliesItem("pc:a", settings(true), () => {}, t).map(({ label, icon }) => ({ label, icon }))).toEqual([{ label: "Speak replies", icon: Volume2 }]);
    expect(forkSpeakRepliesItem("pc:a", settings(true, ["pc:a"]), () => {}, t).map(({ label, icon }) => ({ label, icon }))).toEqual([{ label: "Stop speaking replies", icon: VolumeX }]);
  });

  it("switches the agent's own key, leaving the others", () => {
    const changes: ((current: Settings) => Partial<Settings>)[] = [];
    const update = (change: Partial<Settings> | ((current: Settings) => Partial<Settings>)) => { if (typeof change === "function") changes.push(change); };
    forkSpeakRepliesItem("pc:a", settings(true), update, t)[0]!.run();
    expect(changes[0]!({ speakingAgents: ["pc:b"] } as Settings)).toEqual({ speakingAgents: ["pc:b", "pc:a"] });
    forkSpeakRepliesItem("pc:a", settings(true, ["pc:a"]), update, t)[0]!.run();
    expect(changes[1]!({ speakingAgents: ["pc:a", "pc:b"] } as Settings)).toEqual({ speakingAgents: ["pc:b"] });
  });
});

describe("the reply read aloud", () => {
  const text = (words: string): ConversationPart => ({ kind: "text", text: words });
  const failed = (words: string): ConversationPart => ({ kind: "text", text: words, failed: true });
  const tool = (): ConversationPart => ({ kind: "tool", name: "bash", summary: "ls", input: "ls", output: "" });
  const words = (...parts: ConversationPart[]) => replyToSpeak("p1", { role: "assistant", ts: "t1", parts })?.text;

  it("is only the turn's final message, after its last work", () => {
    expect(words(text("Checking the VPS."), tool(), text("Not there. Trying the other PCs."), tool(), text("Found it on omarchy."), text("It runs."))).toBe("Found it on omarchy.\n\nIt runs.");
  });

  it("is the whole answer of a turn that did no work", () => {
    expect(words(text("One."), text("Two."))).toBe("One.\n\nTwo.");
  });

  it("is the last prose of a turn that ends on work", () => {
    expect(words(text("First."), tool(), text("Last words."), tool())).toBe("Last words.");
  });

  it("leaves out a failed request before the final message", () => {
    expect(words(text("Working."), tool(), failed("Error: 529 overloaded"), text("Done."))).toBe("Done.");
  });

  it("is nothing for a turn that is only a failed request", () => {
    expect(replyToSpeak("p1", { role: "assistant", ts: "t1", parts: [failed("Error: 401 unauthorized")] })).toBeNull();
  });

  it("is nothing for a turn without prose", () => {
    expect(replyToSpeak("p1", { role: "assistant", ts: "t1", parts: [tool()] })).toBeNull();
  });
});

describe("agents that speak their replies", () => {
  class FakeAudioContext {
    state = "running";
    currentTime = 0;
    destination = {};
    async resume() { this.state = "running"; }
    async suspend() { this.state = "suspended"; }
    sampleRate = 24_000;
    createBuffer(channels: number, frames: number, rate: number) { return fakeBuffer(channels, frames, rate); }
    createBufferSource() { return { onended: null, connect() {}, start() {}, stop() {} }; }
  }
  const realFetch = globalThis.fetch;
  const realContext = (globalThis as { AudioContext?: unknown }).AudioContext;
  let page: Page;
  let read: string[];
  let spoken: string[];
  let speechRequested: ReturnType<typeof Promise.withResolvers<void>>;
  beforeAll(() => { Object.assign(globalThis, { AudioContext: FakeAudioContext }); });
  afterAll(() => { Object.assign(globalThis, { AudioContext: realContext }); });
  beforeEach(() => {
    stopSpeech();
    page = openPage();
    read = [];
    spoken = [];
    speechRequested = Promise.withResolvers<void>();
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/speech")) {
        spoken.push((JSON.parse(String(init?.body)) as { text: string }).text);
        speechRequested.resolve();
        return new Response(silentWav());
      }
      const paneId = new URL(url, "http://ovis").searchParams.get("pane_id")!;
      read.push(paneId);
      return Response.json({ source: "pi-transcript", turns: [
        { role: "user", ts: "2026-11-30T10:00:00Z", parts: [{ kind: "text", text: "Go" }] },
        { role: "assistant", ts: `2026-11-30T10:00:0${read.length}Z`, parts: [{ kind: "text", text: `Reply ${read.length} of ${paneId}.` }] },
      ] });
    }) as typeof fetch;
  });
  afterEach(async () => {
    stopSpeech();
    await page.close();
    globalThis.fetch = realFetch;
  });

  const machines = (statuses: Record<string, string>): Machine[] => [{ id: "pc", name: "pc", state: "connected", snapshot: {
    panes: Object.entries(statuses).map(([pane_id, agent_status]) => ({ pane_id, agent: "pi", agent_status, workspace_id: "w1" })),
  } }] as unknown as Machine[];
  function Watcher({ at }: { at: Machine[] }) { useSpeakReplies(at); return null; }
  const show = (statuses: Record<string, string>) => page.render(<SettingsProvider><Watcher at={machines(statuses)} /></SettingsProvider>);

  it("speaks each finished turn of an agent switched on once, and nothing that was there on load", async () => {
    window.localStorage.setItem("ovis:fork-settings", JSON.stringify({ readAloud: true, speakingAgents: ["pc:a"] }));
    await show({ a: "idle", b: "idle" });
    expect(read).toEqual([]);
    await show({ a: "working", b: "working" });
    await show({ a: "done", b: "done" });
    await speechRequested.promise;
    expect(read).toEqual(["a"]);
    expect(spoken).toEqual(["Reply 1 of a."]);
    await show({ a: "done", b: "idle" });
    await show({ a: "idle", b: "idle" });
    expect(read).toEqual(["a"]);
  });

  it("speaks for nobody while Read aloud is off", async () => {
    window.localStorage.setItem("ovis:fork-settings", JSON.stringify({ readAloud: false, speakingAgents: ["pc:a"] }));
    await show({ a: "working" });
    await show({ a: "idle" });
    expect(read).toEqual([]);
  });

  it("speaks for the agent talked to in talk mode while it is open, its own switch untouched", async () => {
    window.localStorage.setItem("ovis:fork-settings", JSON.stringify({ readAloud: true, speakingAgents: [] }));
    talkTo("pc:t", { readAloud: true, speakingAgents: [] });
    await show({ t: "idle" });
    await show({ t: "working" });
    await show({ t: "done" });
    await speechRequested.promise;
    expect(spoken).toEqual(["Reply 1 of t."]);
    talkTo(null, { readAloud: true, speakingAgents: [] });
    await show({ t: "working" });
    await show({ t: "done" });
    expect(read).toEqual(["t"]);
    expect(JSON.parse(window.localStorage.getItem("ovis:fork-settings")!).speakingAgents).toEqual([]);
  });

  it("forgets the agents whose panes are gone", async () => {
    window.localStorage.setItem("ovis:fork-settings", JSON.stringify({ readAloud: true, speakingAgents: ["pc:a", "pc:gone"] }));
    await show({ a: "idle" });
    expect(JSON.parse(window.localStorage.getItem("ovis:fork-settings")!).speakingAgents).toEqual(["pc:a"]);
  });
});

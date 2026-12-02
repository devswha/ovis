import { act } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { Volume2, VolumeX } from "lucide-react";
import { paneStorageId, type Machine } from "../../../shared/machines.ts";
import type { Translate } from "../../lib/i18n.ts";
import { openPage, type Page } from "../../lib/page.fixture.ts";
import { SettingsProvider, useSettings, type Settings } from "../../lib/settings.ts";
import type { ConversationPart } from "../../../shared/protocol.ts";
import { forkSpeakRepliesItem, replyToSpeak, talkTo, useSpeakReplies } from "./speakReplies.tsx";
import { stopSpeech } from "./speech.ts";
import { fakeBuffer, silentWav } from "./speech.fixture.ts";

const t = ((key: string) => key) as Translate;

describe("Speak replies menu item", () => {
  const settings = (readAloud: boolean, speakingAgents: string[] = [], speakEveryone = false, mutedAgents: string[] = []) => ({ readAloud, speakingAgents, speakEveryone, mutedAgents });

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

  it("mutes just that agent while Speak everyone is on, keeping the agents switched on for when it is off", () => {
    const changes: ((current: Settings) => Partial<Settings>)[] = [];
    const update = (change: Partial<Settings> | ((current: Settings) => Partial<Settings>)) => { if (typeof change === "function") changes.push(change); };
    const item = (muted: string[]) => forkSpeakRepliesItem("pc:a", settings(true, ["pc:a"], true, muted), update, t)[0]!;
    expect([item([]), item(["pc:a"])].map(({ label, icon, checked }) => ({ label, icon, checked }))).toEqual([
      { label: "Mute replies", icon: VolumeX, checked: true }, { label: "Speak replies", icon: Volume2, checked: false }]);
    item([]).run();
    expect(changes[0]!({ speakingAgents: ["pc:a"], mutedAgents: ["pc:b"] } as Settings)).toEqual({ mutedAgents: ["pc:b", "pc:a"] });
    item(["pc:a"]).run();
    expect(changes[1]!({ speakingAgents: ["pc:a"], mutedAgents: ["pc:a"] } as Settings)).toEqual({ mutedAgents: [] });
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

  const machines = (statuses: Record<string, string>, parents: Record<string, string> = {}): Machine[] => [{ id: "pc", name: "pc", state: "connected", snapshot: {
    panes: Object.entries(statuses).map(([pane_id, agent_status]) => ({ pane_id, agent: "pi", agent_status, workspace_id: "w1", parent_pane_id: parents[pane_id] })),
    workspaces: [{ workspace_id: "w1", label: "ovis" }],
  } }] as unknown as Machine[];
  let change: ((next: Partial<Settings>) => void) | null = null;
  function Watcher({ at }: { at: Machine[] }) { useSpeakReplies(at); change = useSettings().update; return null; }
  const show = (statuses: Record<string, string>) => page.render(<SettingsProvider><Watcher at={machines(statuses)} /></SettingsProvider>);

  it("speaks each finished turn of an agent switched on once, and nothing that was there on load", async () => {
    window.localStorage.setItem("ovis:fork-settings", JSON.stringify({ readAloud: true, speakingAgents: ["pc:a"] }));
    await show({ a: "idle", b: "idle" });
    expect(read).toEqual([]);
    await show({ a: "working", b: "working" });
    await show({ a: "done", b: "done" });
    await speechRequested.promise;
    expect(read).toEqual(["a"]);
    expect(spoken).toEqual(["Hey, it's pi from ovis.", "Reply 1 of a."]);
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
    talkTo("pc:t", { readAloud: true, speakingAgents: [], speakEveryone: false, mutedAgents: [] });
    await show({ t: "idle" });
    await show({ t: "working" });
    await show({ t: "done" });
    await speechRequested.promise;
    expect(spoken).toEqual(["Reply 1 of t."]);
    talkTo(null, { readAloud: true, speakingAgents: [], speakEveryone: false, mutedAgents: [] });
    await show({ t: "working" });
    await show({ t: "done" });
    expect(read).toEqual(["t"]);
    expect(JSON.parse(window.localStorage.getItem("ovis:fork-settings")!).speakingAgents).toEqual([]);
  });

  it("speaks for every agent but the muted ones while Speak everyone is on", async () => {
    window.localStorage.setItem("ovis:fork-settings", JSON.stringify({ readAloud: true, speakEveryone: true, mutedAgents: ["pc:f"] }));
    await show({ e: "idle", f: "idle" });
    await show({ e: "working", f: "working" });
    await show({ e: "idle", f: "idle" });
    await speechRequested.promise;
    expect(read).toEqual(["e"]);
  });

  it("keeps sub-agents quiet while Speak everyone is on, unless switched on one by one", async () => {
    window.localStorage.setItem("ovis:fork-settings", JSON.stringify({ readAloud: true, speakEveryone: true, speakingAgents: ["pc:sk"] }));
    const parents = { sj: "si", sk: "si" };
    const view = (statuses: Record<string, string>) => page.render(<SettingsProvider><Watcher at={machines(statuses, parents)} /></SettingsProvider>);
    await view({ si: "idle", sj: "idle", sk: "idle" });
    await view({ si: "working", sj: "working", sk: "working" });
    await view({ si: "idle", sj: "idle", sk: "idle" });
    await speechRequested.promise;
    expect([...read].sort()).toEqual(["si", "sk"]);
  });

  it("reads replies in the order their turns ended, however late a transcript comes", async () => {
    window.localStorage.setItem("ovis:fork-settings", JSON.stringify({ readAloud: true, speakEveryone: true }));
    const late = Promise.withResolvers<void>(), fetchNow = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes("pane_id=g")) await late.promise;
      const response = await fetchNow(input, init);
      if (String(input).includes("pane_id=h")) late.resolve();
      return response;
    }) as typeof fetch;
    await show({ g: "idle", h: "idle" });
    await show({ g: "working", h: "working" });
    await show({ g: "idle", h: "working" });
    await show({ g: "idle", h: "idle" });
    await speechRequested.promise;
    expect(spoken).toEqual(["Hey, it's pi from ovis.", "Reply 2 of g."]);
  });

  // a turn of `pane` ends while `Shown` is drawn on a screen where `top` is what lies on top at every point
  const endUnder = async (pane: string, Shown: () => React.JSX.Element, top: string, parents: Record<string, string> = {}) => {
    window.localStorage.setItem("ovis:fork-settings", JSON.stringify({ readAloud: true, speakingAgents: [`pc:${pane}`] }));
    const shown = { left: 0, top: 0, right: 200, bottom: 200, width: 200, height: 200, x: 0, y: 0 };
    page.window.HTMLElement.prototype.getBoundingClientRect = (() => shown) as never;
    document.elementFromPoint = () => document.querySelector(top);
    const view = (statuses: Record<string, string>) => page.render(<SettingsProvider><Shown /><div className="cover" /><Watcher at={machines(statuses, parents)} /></SettingsProvider>);
    await view({ [pane]: "idle" });
    await view({ [pane]: "working" });
    await view({ [pane]: "idle" });
    await speechRequested.promise;
  };
  const chat = (pane: string, lens = "is-chat") => () => <div className={`terminal-stack ${lens}`} data-pane-owner={paneStorageId("pc", pane)} />;

  it("says no intro while the agent's chat is on screen", async () => {
    await endUnder("d", chat("d"), ".terminal-stack");
    expect(spoken).toEqual(["Reply 1 of d."]);
  });

  it("says the intro while another surface covers the agent's chat", async () => {
    await endUnder("i", chat("i"), ".cover");
    expect(spoken).toEqual(["Hey, it's pi from ovis.", "Reply 1 of i."]);
  });

  it("says the intro while only the agent's terminal shows, not its chat", async () => {
    await endUnder("n", chat("n", ""), ".terminal-stack");
    expect(spoken).toEqual(["Hey, it's pi from ovis.", "Reply 1 of n."]);
  });

  it("says the intro for a sub-agent whose pet is hidden behind its agent's desk's +N", async () => {
    const desk = () => <li className="fork-office-desk" data-machine="pc" data-pane="lead" />;
    await endUnder("o", desk, ".fork-office-desk", { o: "lead" });
    expect(spoken).toEqual(["Hey, it's pi from ovis.", "Reply 1 of o."]);
  });

  it("says no intro for a sub-agent whose own pet shows at its agent's desk", async () => {
    const desk = () => <li className="fork-office-desk" data-machine="pc" data-pane="lead"><button type="button" className="fork-office-intern" data-key="pc:q" /></li>;
    await endUnder("q", desk, ".fork-office-intern", { q: "lead" });
    expect(spoken).toEqual(["Reply 1 of q."]);
  });

  it("speaks a turn that was already running when the page loaded", async () => {
    window.localStorage.setItem("ovis:fork-settings", JSON.stringify({ readAloud: true, speakEveryone: true }));
    await show({ r: "working" });
    await show({ r: "idle" });
    await speechRequested.promise;
    expect(read).toEqual(["r"]);
  });

  const until = async (done: () => boolean) => {
    const deadline = Date.now() + 3000;
    while (!done()) { if (Date.now() > deadline) throw new Error(`still waiting, spoken: ${spoken.join(" | ")}`); await Bun.sleep(10); }
  };
  // the transcript of `s` comes late, the reply of `u` waits in line behind it, `meanwhile` happens before s's comes and
  // gives the statuses it left, `v` ends after. Each test has its panes: the speech of a reply id is kept between tests.
  const lineUp = async ([s, u, v]: string[], meanwhile: (statuses: Record<string, string>) => Promise<Record<string, string>>) => {
    window.localStorage.setItem("ovis:fork-settings", JSON.stringify({ readAloud: true, speakEveryone: true }));
    const late = Promise.withResolvers<void>(), fetchNow = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes(`pane_id=${s}`)) await late.promise;
      return fetchNow(input, init);
    }) as typeof fetch;
    const of = (pane: string) => (said: string) => said.includes(` of ${pane}.`);
    await show({ [s!]: "idle", [u!]: "idle", [v!]: "idle" });
    await show({ [s!]: "working", [u!]: "working", [v!]: "working" });
    await show({ [s!]: "idle", [u!]: "idle", [v!]: "working" });
    await until(() => read.includes(u!));
    const after = await meanwhile({ [s!]: "idle", [u!]: "idle", [v!]: "working" });
    late.resolve();
    // s stops for a new turn, so its reply stops if it plays: what plays next is v's reply, never u's dropped one
    await show({ ...after, [s!]: "working", [v!]: "idle" });
    await until(() => spoken.some(of(v!)));
    expect(spoken.filter(of(u!))).toEqual([]);
  };

  it("drops a reply waiting behind a slow transcript once its agent works again", async () => {
    await lineUp(["s", "u", "v"], async (statuses) => { await show({ ...statuses, u: "working" }); return { ...statuses, u: "working" }; });
  });

  it("drops a reply waiting behind a slow transcript when Read aloud goes off, even if back on before its turn", async () => {
    await lineUp(["s2", "u2", "v2"], async (statuses) => {
      await act(() => change!({ readAloud: false })); await show(statuses);
      await act(() => change!({ readAloud: true })); await show(statuses);
      return statuses;
    });
  });

  it("drops a reply waiting behind a slow transcript when its agent is muted, even if unmuted before its turn", async () => {
    await lineUp(["s3", "u3", "v3"], async (statuses) => {
      await act(() => change!({ mutedAgents: ["pc:u3"] })); await show(statuses);
      await act(() => change!({ mutedAgents: [] })); await show(statuses);
      return statuses;
    });
  });

  it("plays a reply lined up behind a stalled transcript as soon as that turn is dropped", async () => {
    window.localStorage.setItem("ovis:fork-settings", JSON.stringify({ readAloud: true, speakEveryone: true }));
    const stalled = Promise.withResolvers<void>(), fetchNow = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes("pane_id=w")) await stalled.promise;
      return fetchNow(input, init);
    }) as typeof fetch;
    try {
      await show({ w: "idle", x: "idle" });
      await show({ w: "working", x: "working" });
      await show({ w: "idle", x: "idle" });
      await until(() => read.includes("x"));
      // w works again while its transcript is still on the way: x's reply no longer waits for it
      await show({ w: "working", x: "idle" });
      await until(() => spoken.some((said) => said.includes(" of x.")));
    } finally { stalled.resolve(); }
  });

  it("plays a reply lined up behind a stalled transcript as soon as talk mode closes on that agent", async () => {
    const speaking = { readAloud: true, speakingAgents: ["pc:z"], speakEveryone: false, mutedAgents: [] };
    window.localStorage.setItem("ovis:fork-settings", JSON.stringify(speaking));
    const stalled = Promise.withResolvers<void>(), fetchNow = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).includes("pane_id=y")) await stalled.promise;
      return fetchNow(input, init);
    }) as typeof fetch;
    talkTo("pc:y", speaking);
    try {
      await show({ y: "idle", z: "idle" });
      await show({ y: "working", z: "working" });
      await show({ y: "idle", z: "idle" });
      await until(() => read.includes("z"));
      // y spoke only for talk mode, and its transcript is still on the way: z's reply no longer waits for it
      talkTo(null, speaking);
      await until(() => spoken.some((said) => said.includes(" of z.")));
    } finally { talkTo(null, speaking); stalled.resolve(); }
  });

  it("forgets the agents whose panes are gone", async () => {
    window.localStorage.setItem("ovis:fork-settings", JSON.stringify({ readAloud: true, speakingAgents: ["pc:a", "pc:gone"], mutedAgents: ["pc:gone"] }));
    await show({ a: "idle" });
    expect(JSON.parse(window.localStorage.getItem("ovis:fork-settings")!)).toMatchObject({ speakingAgents: ["pc:a"], mutedAgents: [] });
  });
});

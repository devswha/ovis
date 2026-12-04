import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { act } from "react";

import type { Machine } from "../../../shared/machines.ts";
import machinesFixture from "../../../site/demo/fixtures/machines.json";
import { AgentSidebar } from "../../components/AgentSidebar.tsx";
import { openPage, type Page } from "../../lib/page.fixture.ts";
import { SettingsProvider } from "../../lib/settings.ts";
import { SettingsQuery } from "../../components/SettingsControls.tsx";
import { ForkPage } from "../settings/SettingsRows.tsx";
import { AgentAvatar } from "../friends/AgentAvatar.tsx";
import { paneStatus } from "../../lib/status.ts";
import { friendKey } from "../../../shared/friends.ts";
import { useAgentFriends } from "../friends/friends.ts";
import { TabFriends } from "../friends/TabFriends.tsx";
import { boardFrames, deskPlan } from "./layout.ts";
import { phaseOf, sceneLayout } from "./scene.ts";
import { seatRows } from "./Office.tsx";
import { OfficeBoard } from "./Room.tsx";
import { Pet } from "./Pet.tsx";
import { PetFace } from "./PetFace.tsx";
import { HORIZON, OFFICE_HEIGHT } from "./layout.ts";
import { dropSpeech, queueSpeech, stopSpeech, toggleSpeechPause } from "../voice/speech.ts";
import { fakeBuffer, silentWav } from "../voice/speech.fixture.ts";

const machines: Machine[] = JSON.parse(JSON.stringify(machinesFixture.machines));
let page: Page;
const descriptors = new Map<string, PropertyDescriptor | undefined>();

beforeEach(() => {
  page = openPage();
  for (const [key, value] of Object.entries({ HTMLElement: page.window.HTMLElement, Element: page.window.Element, Node: page.window.Node, Event: page.window.Event, KeyboardEvent: page.window.KeyboardEvent, CustomEvent: page.window.CustomEvent, ResizeObserver: page.window.ResizeObserver, localStorage: page.window.localStorage })) {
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

const all = (selector: string) => [...page.container.querySelectorAll<HTMLElement>(selector)];

async function draw(fork: Record<string, unknown>, onSelect: (machineId: string, paneId: string) => void = () => {}, shown: Machine[] = machines, selected = { machineId: "local", paneId: "w1C:p1" }) {
  localStorage.setItem("ovis:fork-settings", JSON.stringify(fork));
  await page.render(<SettingsProvider>
    <AgentSidebar machines={shown} selectedMachineId={selected.machineId} selectedPaneId={selected.paneId} stateWord={(machine) => machine.state} onSelect={onSelect} />
  </SettingsProvider>);
}

describe("the pixel office", () => {
  it("keeps the Agents list until the office is picked, then draws a desk per row, each with its harness's pet", async () => {
    await draw({});
    const rows = all(".agent-item").map((row) => row.dataset["pane"]);
    expect(rows.length).toBeGreaterThan(1);
    expect(all(".fork-office")).toEqual([]);
    await page.render(null);

    await draw({ agentsView: "office" });
    expect(all(".agent-item")).toEqual([]);
    // as Pixel HQ's: a pet keeps its desk, in the roster's order, not the list's sort by state
    expect(all(".fork-office-desk").map((desk) => desk.dataset["pane"]).sort()).toEqual(rows.sort());
    const species = (pane: string) => all(`.fork-office-desk[data-pane="${pane}"] .office-pet`)[0]?.dataset["species"];
    expect([species("w1C:p1"), species("w1D:p1"), species("w1E:p1")]).toEqual(["crab", "bot", "sheep"]);
    expect(all(".agent-section-toggle")).toHaveLength(1);
  });

  it("opens an agent from its desk, as its row does, and names each desk", async () => {
    const selected: string[][] = [];
    await draw({ agentsView: "office" }, (machineId, paneId) => selected.push([machineId, paneId]));
    const desk = all('.fork-office-desk[data-pane="w1D:p1"] button')[0]!;
    expect(desk.getAttribute("aria-label")).toContain("Needs you");
    await act(async () => { desk.click(); });
    expect(selected).toEqual([["local", "w1D:p1"]]);
    expect(all('.fork-office-desk[data-pane="w1C:p1"] button')[0]!.getAttribute("aria-current")).toBe("true");
  });

  it("seats only the selected workspace's agents with Only this workspace on", async () => {
    await draw({ agentsView: "office", officeThisWorkspace: true });
    expect(all(".fork-office-desk").map((desk) => desk.dataset["pane"])).toEqual(["w1C:p1"]);
  });

  it("fills the sidebar even when Agents was folded and filters desks without opening another pane", async () => {
    localStorage.setItem("ovis:agents-collapsed", "1");
    const selected: string[] = [];
    await draw({ agentsView: "office", officeFullHeight: true, officeThisWorkspace: true }, (_machine, pane) => selected.push(pane));
    expect(all(".agent-section-toggle")).toHaveLength(0);
    const desks = () => all(".fork-office-desk").map((desk) => desk.dataset["pane"]);
    expect(desks().length).toBeGreaterThan(1);

    const board = all("button.fork-office-board")[0]!;
    await act(async () => { board.click(); });
    const choices = all("button.fork-office-place");
    expect(choices[0]?.textContent).toBe("All workspaces");
    expect(choices[0]?.getAttribute("aria-current")).toBe("true");
    const label = machines[0]!.snapshot!.workspaces.find(({ workspace_id }) => workspace_id === "w1C")?.label;
    const place = choices.find((choice) => choice.querySelector(".fork-office-place-name")?.textContent === label);
    expect(place).toBeDefined();
    await act(async () => { place!.click(); });
    expect(desks()).toEqual(["w1C:p1"]);
    expect(selected).toEqual([]);

    await act(async () => { board.click(); });
    await act(async () => { all("button.fork-office-place")[0]!.click(); });
    expect(desks().length).toBeGreaterThan(1);
  });

  it("seats nobody with Only this workspace on when the selected pane's PC runs no agent", async () => {
    // a second PC with only a shell, selected while the agents run on the first
    const shell: Machine = { ...structuredClone(machines[0]!), id: "pc-b" };
    shell.snapshot = { ...shell.snapshot!, panes: shell.snapshot!.panes.filter((pane) => pane.agent == null) };
    const shellPane = shell.snapshot.panes[0]!.pane_id;
    await draw({ agentsView: "office", officeThisWorkspace: true }, () => {}, [...machines, shell], { machineId: "pc-b", paneId: shellPane });
    expect(all(".fork-office-desk").map((desk) => desk.dataset["pane"])).toEqual([]);
    expect(all(".fork-office-empty").length).toBe(1);
  });

  it("seats an agent's sub-agents at the front of its desk as tiny pets, three and then +N, and counts them", async () => {
    const team: Machine[] = structuredClone(machines);
    const lead = team[0]!.snapshot!.panes.find((pane) => pane.pane_id === "w1C:p1")!;
    const agents = team[0]!.snapshot!.agents ?? [];
    for (let i = 1; i <= 5; i++) {
      const pane = { ...structuredClone(lead), pane_id: `w1C:s${i}`, parent_pane_id: lead.pane_id, agent: i === 1 ? "codex" : "claude" };
      team[0]!.snapshot!.panes.push(pane);
      const own = agents.find((agent) => agent.pane_id === lead.pane_id);
      if (own) agents.push({ ...structuredClone(own), pane_id: pane.pane_id, agent: pane.agent });
    }
    const selected: string[] = [];
    await draw({ agentsView: "office" }, (_machine, pane) => selected.push(pane), team);
    expect(all(".fork-office-desk").map((desk) => desk.dataset["pane"])).not.toContain("w1C:s1");
    const desk = all('.fork-office-desk[data-pane="w1C:p1"]')[0]!;
    expect([...desk.querySelectorAll<HTMLElement>(".fork-office-intern .office-pet")].map((pet) => pet.dataset["species"])).toEqual(["bot", "crab", "crab"]);
    expect(desk.querySelector(".fork-office-more")?.textContent).toBe("+2");
    expect(desk.querySelector("button")?.getAttribute("aria-label")).toContain("5 sub-agents");
    // each intern opens its own pane, and +N walks on to the ones it hides
    const interns = [...desk.querySelectorAll<HTMLButtonElement>("button.fork-office-intern")];
    expect(interns.map((intern) => intern.getAttribute("aria-label")?.split(" · ")[1])).toEqual(["Working", "Working", "Working"]);
    await act(async () => { interns[1]!.click(); });
    await act(async () => { desk.querySelector<HTMLButtonElement>("button.fork-office-more")!.click(); });
    expect(selected).toEqual(["w1C:s2", "w1C:s4"]);
  });
});

describe("an agent reading its reply aloud", () => {
  let answer: () => void = () => {};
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
  const realFetch = globalThis.fetch, realContext = (globalThis as { AudioContext?: unknown }).AudioContext;
  beforeEach(() => {
    Object.assign(globalThis, { AudioContext: FakeAudioContext });
    // the server answers when the test lets it: until then the reply is loading
    const answered = new Promise<void>((resolve) => { answer = resolve; });
    globalThis.fetch = Object.assign(async () => { await answered; return new Response(silentWav()); }, { preconnect: realFetch.preconnect });
  });
  afterEach(async () => {
    await act(async () => { stopSpeech(); });
    globalThis.fetch = realFetch;
    Object.assign(globalThis, { AudioContext: realContext });
  });
  const startReply = () => act(async () => { answer(); });
  const bubbles = (pane: string) => all(`.fork-office-desk[data-pane="${pane}"] .fork-office-cubicle .office-bubble`).length;
  const label = (pane: string) => all(`.fork-office-desk[data-pane="${pane}"] button`)[0]!.getAttribute("aria-label");

  it("shows a speech bubble over that agent's pet only while its reply plays", async () => {
    await draw({ agentsView: "office" });
    await act(async () => { queueSpeech("local:w1C:p1", "w1C:p1:1", "Hello there.", "alba"); });
    expect(bubbles("w1C:p1")).toBe(0);
    await startReply();
    expect([bubbles("w1C:p1"), bubbles("w1D:p1"), bubbles("w1E:p1")]).toEqual([1, 0, 0]);
    // its desk paints above the others, so a desk drawn after it does not cover the bubble
    expect(all('.fork-office-desk.is-speaking').map((desk) => desk.getAttribute("data-pane"))).toEqual(["w1C:p1"]);
    expect(label("w1C:p1")).toContain("Speaking");
    expect(label("w1D:p1")).not.toContain("Speaking");
    await act(async () => { toggleSpeechPause(); });
    expect(bubbles("w1C:p1")).toBe(0);
    await act(async () => { toggleSpeechPause(); });
    expect(bubbles("w1C:p1")).toBe(1);
    // it works again, which stops its reply
    await act(async () => { dropSpeech("local:w1C:p1"); });
    expect(bubbles("w1C:p1")).toBe(0);
    expect(label("w1C:p1")).not.toContain("Speaking");
  });

  it("shows a speaking sub-agent's bubble above the neighboring pet, on whole pixels", async () => {
    const team: Machine[] = structuredClone(machines);
    const lead = team[0]!.snapshot!.panes.find((pane) => pane.pane_id === "w1C:p1")!;
    for (const pane_id of ["w1C:s1", "w1C:s2"]) {
      team[0]!.snapshot!.panes.push({ ...structuredClone(lead), pane_id, parent_pane_id: lead.pane_id });
    }
    const style = document.createElement("style");
    style.textContent = await Bun.file(new URL("./office.css", import.meta.url)).text();
    document.head.append(style);
    await draw({ agentsView: "office" }, () => {}, team);
    await act(async () => { queueSpeech("local:w1C:s1", "w1C:s1:1", "Hello there.", "alba"); });
    await startReply();
    const desk = all('.fork-office-desk[data-pane="w1C:p1"]')[0]!;
    expect([desk.querySelectorAll(".fork-office-intern .office-bubble").length, bubbles("w1C:p1")]).toEqual([1, 0]);
    const [intern, neighbor] = desk.querySelectorAll(".fork-office-intern");
    expect(intern!.getAttribute("aria-label")).toContain("Speaking");
    expect(neighbor!.querySelectorAll(".office-bubble")).toHaveLength(0);
    // three dots, each a layer that pops in after the one before it
    expect(intern!.querySelectorAll(".office-pop")).toHaveLength(3);
    // The stacking priority needs to be on the seat, not the animated layer inside it.
    const seatLayer = (seat: Element) => Number(getComputedStyle(seat).zIndex) || 0;
    expect(seatLayer(intern!)).toBeGreaterThan(seatLayer(neighbor!));
    // On a 1x screen, crisp SVG edges round a subpixel edge unevenly: every edge lies a whole number of pixels from the
    // frame's corner, and the bubble sits above the head (the frame's top)
    const pet = intern!.querySelector<HTMLElement>(".office-pet")!;
    const svg = pet.querySelector(".office-bubble")!.closest("svg")!;
    const [left, top, width, height] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    const pixelsPerUnit = Math.min(parseFloat(pet.style.width) / width!, parseFloat(pet.style.height) / height!);
    const rects = [...pet.querySelectorAll(".office-bubble rect, .office-pop rect")];
    expect(rects.length).toBeGreaterThan(3);
    const whole = (units: number) => Math.abs(units * pixelsPerUnit - Math.round(units * pixelsPerUnit)) < 1e-6;
    for (const rect of rects) {
      const [x, y, w, h] = ["x", "y", "width", "height"].map((name) => Number(rect.getAttribute(name)));
      expect([whole(x! - left!), whole(y! - top!), whole(w!), whole(h!), Math.round(w! * pixelsPerUnit) >= 1, y! + h! <= 0]).toEqual([true, true, true, true, true, true]);
    }
    await act(async () => { toggleSpeechPause(); });
    expect(seatLayer(intern!)).toBe(seatLayer(neighbor!));
  });
});

describe("the office's layout and board", () => {
  it("still gives a desk to panes whose parents point at each other", () => {
    const row = (pane_id: string, parent_pane_id: string) => ({ machine: { id: "local" }, entry: { pane: { pane_id, parent_pane_id } } });
    const seats = seatRows([row("a", "b"), row("b", "a")]);
    expect(seats.map(({ lead, interns }) => [lead.entry.pane.pane_id, interns.length])).toEqual([["a", 1]]);
  });

  it("shrinks the desks until they all fit, then grows the floor", () => {
    expect([deskPlan(268, 3, true).scale, deskPlan(268, 3, true).cols]).toEqual([1, 2]);
    expect(deskPlan(268, 12, true).scale).toBeLessThan(1);
    const crowd = deskPlan(268, 80, true);
    expect([crowd.scale, crowd.height > deskPlan(268, 12, true).height]).toEqual([0.42, true]);
  });

  it("says who needs you, else rests on the workspace and its merged pull requests, cycling only the news", () => {
    const now = Date.UTC(2026, 10, 30, 12);
    const agents = [{ name: "ovis", status: "done", changedAt: now - 14 * 60000 }, { name: "site", status: "idle" }];
    const idle = [{ name: "site", status: "idle" }];
    expect(boardFrames([...agents, { name: "api", status: "blocked" }], 0, 260, now, { place: "checkout-api", merged: 3 })).toEqual({ needs: true, frames: Array<string>(12).fill("! API NEEDS YOU"), still: "! API NEEDS YOU", lines: ["! API NEEDS YOU"] });
    // resting, it holds still: the name at the left, the count at the right end
    const resting = boardFrames(idle, 0, 260, now, { place: "checkout-api", merged: 3 });
    expect(new Set(resting.frames).size).toBe(1);
    expect([resting.frames[0]!.startsWith("CHECKOUT-API "), resting.frames[0]!.endsWith(" 3 PRS SHIPPED"), resting.lines]).toEqual([true, true, ["CHECKOUT-API · 3 PRS SHIPPED"]]);
    expect(boardFrames(idle, 0, 260, now, { place: "checkout-api", merged: 1 }).lines).toEqual(["CHECKOUT-API · 1 PR SHIPPED"]);
    expect(boardFrames(idle, 0, 260, now, { place: "checkout-api" }).lines).toEqual(["CHECKOUT-API"]);
    // news cycles between the resting line, which comes first
    expect(boardFrames(agents, 0, 260, now, { place: "checkout-api", merged: 3 }).lines).toEqual(["CHECKOUT-API · 3 PRS SHIPPED", "OVIS SHIPPED 14M"]);
    // every workspace's office: the news alone, else ALL QUIET
    expect(boardFrames(agents, 2, 260, now).lines).toEqual(["OVIS SHIPPED 14M", "2 HELPERS AT WORK"]);
    expect(boardFrames(idle, 0, 260, now).lines).toEqual(["ALL QUIET"]);
    // a sub-agent finishing is its lead's news, not the board's
    expect(boardFrames([{ name: "helper", status: "done", changedAt: now - 60000, helper: true }], 0, 260, now).lines).toEqual(["ALL QUIET"]);
    // a long name scrolls by to its end, and holds still in a short form that fits
    const long = boardFrames([{ name: "Investigate the authentication failure", status: "blocked" }], 0, 90, now);
    expect([long.frames.at(-1)?.endsWith("NEEDS YOU"), long.still]).toEqual([true, "! 1 NEEDS YOU"]);
    // a narrow board gives the name way to the count
    const narrow = boardFrames(idle, 0, 90, now, { place: "a-very-long-workspace-name", merged: 12 });
    expect([narrow.frames[0]!.length, narrow.frames[0]!.endsWith("12 PRS SHIPPED")]).toEqual([16, true]);
  });

  it("gives the board's whole lines to a tap, a key or a screen reader, without motion", async () => {
    const now = Date.UTC(2026, 10, 30, 12);
    await page.render(<OfficeBoard width={250} room={OFFICE_HEIGHT} office={OFFICE_HEIGHT} agents={[{ name: "Investigate the authentication failure", status: "blocked" }]} load={0} now={now} />);
    const board = all("button.fork-office-board")[0]!;
    expect([board.getAttribute("aria-label"), board.title, board.getAttribute("aria-expanded")]).toEqual(["! INVESTIGATE THE AUTHENTICATION FAILURE NEEDS YOU", "! INVESTIGATE THE AUTHENTICATION FAILURE NEEDS YOU", "false"]);
    await act(async () => { board.click(); });
    expect([board.getAttribute("aria-expanded"), all(".fork-office-board-full")[0]?.textContent]).toEqual(["true", "! INVESTIGATE THE AUTHENTICATION FAILURE NEEDS YOU"]);
  });

  it("keeps the board's open lines inside the office, scrolling the rest", async () => {
    const blocked = Array.from({ length: 6 }, (_, i) => ({ name: `Investigate authentication failure ${i + 1}`, status: "blocked" }));
    const office = HORIZON + 48;
    await page.render(<OfficeBoard width={250} room={OFFICE_HEIGHT} office={office} agents={blocked} load={0} now={0} />);
    await act(async () => { all("button.fork-office-board")[0]!.click(); });
    const B = sceneLayout(250, OFFICE_HEIGHT, OFFICE_HEIGHT).board!;
    const full = all(".fork-office-board-full")[0]!;
    // the panel opens 4px under the board, 1px border on each side
    expect(B.y + B.h + 4 + parseFloat(full.style.maxHeight)).toBeLessThanOrEqual(office - 4);
  });

  it("scrolls the open board's lines from the board's own keys, keeping it open", async () => {
    const blocked = Array.from({ length: 6 }, (_, i) => ({ name: `Investigate authentication failure ${i + 1}`, status: "blocked" }));
    await page.render(<OfficeBoard width={250} room={OFFICE_HEIGHT} office={HORIZON + 48} agents={blocked} load={0} now={0} />);
    const board = all("button.fork-office-board")[0]!;
    await act(async () => { board.click(); });
    const full = all(".fork-office-board-full")[0]!;
    const key = (name: string) => { const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }); board.dispatchEvent(event); return event.defaultPrevented; };
    expect([key("ArrowDown"), full.scrollTop, key("Home"), full.scrollTop, key("Tab"), board.getAttribute("aria-expanded")]).toEqual([true, 40, true, 0, false, "true"]);
  });

  it("follows the local clock from dawn to day, dusk and night", () => {
    expect([6, 12, 19, 23].map((hour) => phaseOf(new Date(2026, 10, 30, hour)).name)).toEqual(["dawn", "day", "dusk", "night"]);
  });
});

describe("Settings → Fork → Agents section", () => {
  it("finds either tab's rows in settings search, whichever tab is picked", async () => {
    for (const agentsView of ["default", "friends", "office"]) {
      localStorage.setItem("ovis:fork-settings", JSON.stringify({ agentsView }));
      for (const word of ["workspace", "badge"]) {
        await page.render(<SettingsProvider><SettingsQuery.Provider value={[word]}><ForkPage /></SettingsQuery.Provider></SettingsProvider>);
        expect([agentsView, word, page.container.textContent?.includes(word === "badge" ? "Harness badge" : "Only this workspace")]).toEqual([agentsView, word, true]);
        await page.render(null);
      }
    }
  });

  it("hides Only this workspace while Full height is on", async () => {
    localStorage.setItem("ovis:fork-settings", JSON.stringify({ agentsView: "office", officeFullHeight: true, officeThisWorkspace: true }));
    await page.render(<SettingsProvider><SettingsQuery.Provider value={["workspace"]}><ForkPage /></SettingsQuery.Provider></SettingsProvider>);
    expect(page.container.textContent).not.toContain("Only this workspace");
  });

  it("finds the Agents section choice by its tabs' names and the Agent friends switch it replaced", async () => {
    for (const words of [["agent", "friends"], ["default"], ["pixel", "office"]]) {
      await page.render(<SettingsProvider><SettingsQuery.Provider value={words}><ForkPage /></SettingsQuery.Provider></SettingsProvider>);
      expect([words, page.container.textContent?.includes("Agents section")]).toEqual([words, true]);
      await page.render(null);
    }
  });
});

describe("one identity with Pixel office", () => {
  const panes = machines[0]!.snapshot!.panes;
  const pane = panes.find((candidate) => candidate.pane_id === "w1C:p1")!;
  async function face(agentsView: string, friendBadge = false) {
    localStorage.setItem("ovis:fork-settings", JSON.stringify({ agentsView, friendBadge }));
    await page.render(<SettingsProvider>
      <span className="test-agent-face"><AgentAvatar agent="claude" size={32} paneId={pane.pane_id} machineId="local" status={paneStatus(pane)} /></span>
      <TabFriends panes={[pane]}><span className="tab-mark" /></TabFriends>
    </SettingsProvider>);
  }

  it("draws the agent's harness pet, in its mood, in the shared avatar, and keeps the tab's mark as Pixel HQ's tabs do", async () => {
    await face("office");
    const pets = all(".agent-friend.is-pet > .office-pet");
    expect(pets.map((pet) => [pet.closest(".test-agent-face, .tab-strip-faces")?.className, pet.dataset["species"]]))
      .toEqual([["test-agent-face", "crab"]]);
    expect(all(".agent-friend img")).toEqual([]);
    expect(all(".tab-mark")).toHaveLength(1);
    expect(pets[0]!.dataset["mood"]).toBe("stab");
    await page.render(null);

    await face("default");
    expect(all(".office-pet")).toEqual([]);
    expect(all(".test-agent-face .agent-mark, .tab-mark")).toHaveLength(2);
  });

  it("draws the desk's pet with its laptop, as Pixel HQ's rows draw duckMood, with no harness badge even when Harness badge is on", async () => {
    await face("office", true);
    const pets = all(".agent-friend.is-pet > .office-pet");
    // the desk pet's own frame, room for its props to the left
    expect(pets.map((pet) => pet.querySelector("svg")?.getAttribute("viewBox"))).toEqual(["-118 0 368 240"]);
    expect(all(".agent-friend-badge, .agent-friend .agent-mark")).toEqual([]);
    // typing behind its laptop, whose screen light and lid glow blink as at the desk
    expect([pets[0]!.dataset["mood"], pets[0]!.querySelectorAll(".office-blink").length]).toEqual(["stab", 2]);
    await page.render(null);
  });

  it("moves a resting face as its desk pet moves: the bob and the mug's steam", async () => {
    const proto = page.window.Element.prototype as unknown as { animate?: unknown };
    const moved: string[] = [];
    proto.animate = function (this: Element) {
      moved.push(this.className);
      return { finished: new Promise(() => {}), cancel() {}, play() {}, pause() {} };
    };
    try {
      await page.render(<><PetFace agent="claude" status="idle" /><Pet species="crab" mood="content" height={96} /></>);
      const [face, desk] = all(".office-pet");
      expect([face!.dataset["mood"], desk!.dataset["mood"]]).toEqual(["content", "content"]);
      expect(moved).toEqual(Array<string[]>(2).fill(["office-pet-part office-blink", "office-pet-part office-move"]).flat());
    } finally {
      delete proto.animate;
      await page.render(null);
    }
  });

  it("keeps a split tab's marks with the office even when the server has told a friend for one", async () => {
    const lead = { ...pane, agent: "claude" }, second = { ...pane, pane_id: "w1C:p9", agent: "codex" };
    const known: Machine[] = structuredClone(machines);
    known[0]!.snapshot!.panes.push(second);
    const real = globalThis.fetch;
    globalThis.fetch = (async () => Response.json({ friends: { [friendKey("local", lead.pane_id)]: "neko" } })) as unknown as typeof fetch;
    try {
      // with Friends on, the browser hears the friend of the lead pane...
      const Probe = () => { useAgentFriends(known); return <TabFriends panes={[lead, second]}><span className="tab-mark" /></TabFriends>; };
      localStorage.setItem("ovis:fork-settings", JSON.stringify({ agentsView: "friends" }));
      await page.render(<SettingsProvider><Probe /></SettingsProvider>);
      const deadline = Date.now() + 5_000;
      while (all(".tab-strip-faces .agent-friend img").length === 0) {
        if (Date.now() > deadline) throw new Error("the friend never arrived");
        await Bun.sleep(10);
        await act(async () => { await Promise.resolve(); });
      }
      expect(all(".tab-strip-faces .agent-friend img")).toHaveLength(1);
      await page.render(null);
      // ...and keeps it when the office is chosen, yet draws no friend there: the tab keeps its marks
      localStorage.setItem("ovis:fork-settings", JSON.stringify({ agentsView: "office" }));
      await page.render(<SettingsProvider><Probe /></SettingsProvider>);
      expect(all(".tab-strip-faces, .agent-friend")).toEqual([]);
      expect(all(".tab-mark")).toHaveLength(1);
    } finally {
      globalThis.fetch = real;
    }
  });
});

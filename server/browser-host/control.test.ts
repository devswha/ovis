import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import type { BrowserInput } from "../../shared/browser-input.ts";
import { chromeProgram } from "./chrome.ts";
import { type Client, connectionData } from "../core/connections.ts";
import { CONTROL_IDLE_MS, TabHolds } from "./control.ts";
import { createBrowserControl } from "./frames.ts";
import { ServerBrowser } from "./host.ts";

/**
 * A person taking an agent's tab of a server's own browser in a real headless Chrome of this PC, the agent connected
 * through Playwright as its browser tool would be: the agent's commands wait while the person drives the tab, Korean
 * composed on the person's device lands whole, and the agent goes on once the tab is given back.
 */
const program = chromeProgram(process.platform, process.env["PATH"] ?? "");
const key = `claude-${"a".repeat(32)}`, token = "A".repeat(43);
// the field fills the top half of the page, so a press at a quarter of the picture's height lands in it
const PAGE = `<!doctype html><title>Form</title><form onsubmit="document.title = this.field.value; return false"><input name="field" style="position:fixed;left:0;top:0;width:100vw;height:50vh"></form>`;
let root: string;
let site: ReturnType<typeof Bun.serve>;
let host: ServerBrowser;

beforeAll(async () => {
  if (program === null) return;
  root = mkdtempSync(join(tmpdir(), "ovis-server-browser-control-"));
  mkdirSync(join(root, "tokens"), { mode: 0o700 });
  writeFileSync(join(root, "tokens", `${key}.token`), token, { mode: 0o600 });
  writeFileSync(join(root, "tokens", `${key}.pane`), "pa", { mode: 0o600 });
  site = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response(PAGE, { headers: { "content-type": "text/html" } }) });
  host = new ServerBrowser({ dir: join(root, "browser"), tokensDir: join(root, "tokens"), program, enabled: () => true, rules: { policy: () => ({ blocked: [], ovis: [] }), ownAddresses: () => [] } });
  await host.start();
});

afterAll(() => {
  if (program === null) return;
  host.stop(false);
  site.stop(true);
  rmSync(root, { recursive: true, force: true });
});

const mouse = (type: "pressed" | "released"): BrowserInput => ({ kind: "mouse", type, x: 0.5, y: 0.25, button: "left", clicks: 1, modifiers: 0 });
const press = (keyName: string, code: string, modifiers = 0): BrowserInput[] => [
  { kind: "key", type: "down", key: keyName, code, text: "", modifiers },
  { kind: "key", type: "up", key: keyName, code, text: "", modifiers },
];
/** "한글" as a Korean input method composes it, jamo by jamo, each syllable committed */
const KOREAN: BrowserInput[] = [
  { kind: "compose", text: "ㅎ", start: 1, end: 1 }, { kind: "compose", text: "하", start: 1, end: 1 }, { kind: "compose", text: "한", start: 1, end: 1 }, { kind: "insert", text: "한" },
  { kind: "compose", text: "ㄱ", start: 1, end: 1 }, { kind: "compose", text: "그", start: 1, end: 1 }, { kind: "compose", text: "글", start: 1, end: 1 }, { kind: "insert", text: "글" },
];

describe.skipIf(program === null)("a person taking an agent's tab of a server's own browser", () => {
  it("holds the agent's commands while the person drives the tab, and the agent goes on once it is given back", async () => {
    const agent = await chromium.connectOverCDP(`http://127.0.0.1:${host.door.address}/${token}`, { timeout: 30_000 });
    const person = {}, other = {};
    try {
      const page = await agent.contexts()[0]!.newPage();
      await page.goto(`http://127.0.0.1:${site.port}/form`);
      const [tab] = await host.tabs();
      expect(await host.take("no-such-tab", person)).toBeNull();
      expect(await host.take(tab!.id, person)).toBe(true);
      expect(await host.take(tab!.id, other)).toBe(false);
      expect(await host.input(tab!.id, other, { kind: "copy" })).toBe(false);

      let answered = false;
      const read = page.title().then((title) => { answered = true; return title; });
      for (const input of [mouse("pressed"), mouse("released"), ...KOREAN, ...press("Enter", "Enter")]) expect(await host.input(tab!.id, person, input)).toEqual({});
      for (const input of press("a", "KeyA", 2)) await host.input(tab!.id, person, input);
      expect(await host.input(tab!.id, person, { kind: "copy" })).toEqual({ copied: "한글" });
      // every input above was a round trip through the same browser, in which an agent's command not held would have had its answer
      expect(answered).toBe(false);

      await host.give(tab!.id, person);
      expect(await read).toBe("한글");
      expect(await page.locator("input").inputValue()).toBe("한글");
      expect(await host.input(tab!.id, person, { kind: "copy" })).toBe(false);
    } finally {
      await host.leave(person);
      await agent.close();
    }
  }, 60_000);

  it("lets only a connection that may type take a tab over /ws, and tells every connection who holds it", async () => {
    const agent = await chromium.connectOverCDP(`http://127.0.0.1:${host.door.address}/${token}`, { timeout: 30_000 });
    const connection = (data: Parameters<typeof connectionData>[0]) => {
      const frames: Record<string, unknown>[] = [];
      const client: Client = { data: connectionData(data), readyState: WebSocket.OPEN, close() {}, getBufferedAmount: () => 0, send: (raw: string) => frames.push(JSON.parse(raw)) };
      return { client, frames };
    };
    const person = connection({ deviceId: undefined, readOnly: false }), watcher = connection({ deviceId: undefined, readOnly: true }), lan = connection({ deviceId: undefined, readOnly: false, open: true });
    const control = createBrowserControl({ browser: host, clients: new Set([person.client, watcher.client, lan.client]), mayType: (client) => client.data.readOnly !== true });
    try {
      const page = await agent.contexts()[0]!.newPage();
      await page.goto(`http://127.0.0.1:${site.port}/frames`);
      const tab = (await host.tabs()).find((each) => each.address.endsWith("/frames"))!.id;
      for (const refused of [watcher, lan]) {
        await control.frames["browser-control"](refused.client, { type: "browser-control", tab, action: "take" });
        await control.frames["browser-input"](refused.client, { type: "browser-input", tab, input: { kind: "copy" } });
        expect(refused.frames.map((frame) => frame["code"])).toEqual(["browser_refused", "browser_refused"]);
      }
      await control.frames["browser-input"](person.client, { type: "browser-input", tab, input: { kind: "copy" } });
      expect(person.frames.at(-1)).toMatchObject({ code: "browser_not_held" });
      await control.frames["browser-control"](person.client, { type: "browser-control", tab, action: "take" });
      expect(person.frames.at(-1)).toEqual({ type: "browser-control", tab, holder: "you" });
      expect(watcher.frames.at(-1)).toEqual({ type: "browser-control", tab, holder: "other" });
      await control.frames["browser-input"](person.client, { type: "browser-input", tab, input: { kind: "copy" } });
      expect(person.frames.at(-1)).toEqual({ type: "browser-copied", tab, text: "" });
      await control.frames["browser-control"](person.client, { type: "browser-control", tab, action: "give" });
      expect(watcher.frames.at(-1)).toEqual({ type: "browser-control", tab, holder: null });
    } finally {
      control.leave(person.client);
      await agent.close();
    }
  }, 60_000);

  it("gives the tab back when its holder's connection ends", async () => {
    const agent = await chromium.connectOverCDP(`http://127.0.0.1:${host.door.address}/${token}`, { timeout: 30_000 });
    try {
      const page = await agent.contexts()[0]!.newPage();
      await page.goto(`http://127.0.0.1:${site.port}/again`);
      const tab = (await host.tabs()).find((each) => each.address.endsWith("/again"))!;
      const person = {};
      expect(await host.take(tab.id, person)).toBe(true);
      const read = page.title();
      await host.leave(person);
      expect(await read).toBe("Form");
    } finally {
      await agent.close();
    }
  }, 60_000);
});

describe("holding a tab", () => {
  it("gives it back after a minute without input from its holder, and to whoever waits for it", async () => {
    const timers = new Map<number, { run: () => void; ms: number }>();
    let next = 0;
    const told: [string, object | null][] = [];
    const holds = new TabHolds((tab, holder) => told.push([tab, holder]), {
      setTimeout: (run, ms) => { timers.set(++next, { run, ms }); return next; },
      clearTimeout: (timer) => { timers.delete(timer as number); },
    });
    const person = {};
    expect(holds.take("t", person)).toBe(true);
    expect(holds.touch("t", person)).toBe(true);
    // only the newest input's timer is left, a minute long
    expect([...timers.values()].map((timer) => timer.ms)).toEqual([CONTROL_IDLE_MS]);
    const freed = holds.free("t");
    [...timers.values()][0]!.run();
    await freed;
    expect(holds.holder("t")).toBeNull();
    expect(told).toEqual([["t", person], ["t", null]]);
    expect(holds.touch("t", person)).toBe(false);
  });
});

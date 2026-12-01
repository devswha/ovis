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
import { handleServerBrowserRequest } from "./routes.ts";
import { Chooser } from "./upload.ts";
import { MAX_UPLOAD_BYTES } from "../../shared/browser-input.ts";

/**
 * A person taking an agent's tab of a server's own browser in a real headless Chrome of this PC, the agent connected
 * through Playwright as its browser tool would be: the agent's commands wait while the person drives the tab, Korean
 * composed on the person's device lands whole, and the agent goes on once the tab is given back.
 */
const program = chromeProgram(process.platform, process.env["PATH"] ?? "");
const key = `claude-${"a".repeat(32)}`, token = "A".repeat(43);
// the field fills the top half of the page, so a press at a quarter of the picture's height lands in it
const PAGE = `<!doctype html><title>Form</title><form onsubmit="document.title = this.field.value; return false"><input name="field" style="position:fixed;left:0;top:0;width:100vw;height:50vh"></form>`;
const UPLOAD = `<!doctype html><title>Upload</title><input type="file" multiple style="position:fixed;left:0;top:0;width:100vw;height:100vh">`;
/** the held page's button adds a frame of another site (its own renderer, which the agent's client attaches paused) */
const parent = (port: number | undefined) => `<!doctype html><title>Parent</title><button style="position:fixed;inset:0" onclick="const frame = document.createElement('iframe'); frame.src = 'http://localhost:${port}/child'; document.body.append(frame)">Add</button>`;
let frameScript: (() => void) | null = null;
let root: string;
let site: ReturnType<typeof Bun.serve>;
let host: ServerBrowser;

beforeAll(async () => {
  if (program === null) return;
  root = mkdtempSync(join(tmpdir(), "ovis-server-browser-control-"));
  mkdirSync(join(root, "tokens"), { mode: 0o700 });
  writeFileSync(join(root, "tokens", `${key}.token`), token, { mode: 0o600 });
  writeFileSync(join(root, "tokens", `${key}.pane`), "pa", { mode: 0o600 });
  site = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: (request) => {
    const path = new URL(request.url).pathname;
    if (path === "/frame.js") {
      frameScript?.();
      return new Response("", { headers: { "content-type": "text/javascript" } });
    }
    const page = path === "/upload" ? UPLOAD : path === "/parent" ? parent(site.port) : path === "/child" ? `<script src="/frame.js"></script>` : PAGE;
    return new Response(page, { headers: { "content-type": "text/html" } });
  } });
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

  it("gives the file chooser a page opened while held the files the holder's device sends, in chunks under its ticket", async () => {
    const agent = await chromium.connectOverCDP(`http://127.0.0.1:${host.door.address}/${token}`, { timeout: 30_000 });
    const person = {};
    try {
      const page = await agent.contexts()[0]!.newPage();
      await page.goto(`http://127.0.0.1:${site.port}/upload`);
      const tab = (await host.tabs()).find((each) => each.address.endsWith("/upload"))!.id;
      expect(await host.take(tab, person)).toBe(true);
      const opened = new Promise<{ holder: object; ticket: string; multiple: boolean }>((heard) => {
        const off = host.onChooser((_, holder, chooser) => { off(); heard({ holder, ticket: chooser.ticket, multiple: chooser.multiple }); });
      });
      const click = { kind: "mouse", x: 0.5, y: 0.5, button: "left", clicks: 1, modifiers: 0 } as const;
      await host.input(tab, person, { ...click, type: "pressed" });
      await host.input(tab, person, { ...click, type: "released" });
      const { holder, ticket, multiple } = await opened;
      expect(holder).toBe(person);
      expect(multiple).toBe(true);
      const files = `/api/browser/tabs/${tab}/files`;
      const put = (offset: number, body: string, name = "../notes.txt", given = ticket) =>
        handleServerBrowserRequest(new Request(`http://pc${files}/0?ticket=${given}&name=${encodeURIComponent(name)}&offset=${offset}`, { method: "PUT", body }), `${files}/0`, host);
      const choose = (sizes: number[]) => handleServerBrowserRequest(new Request(`http://pc${files}?ticket=${ticket}`, { method: "POST", body: JSON.stringify({ sizes }) }), files, host);
      expect((await put(0, "hello ", "notes.txt", "not-the-ticket")).status).toBe(409);
      expect((await put(0, "hello ")).status).toBe(204);
      expect((await put(0, "again")).status).toBe(409);
      expect((await put(6, "world")).status).toBe(204);
      expect((await choose([5])).status).toBe(409);
      expect((await choose([11])).status).toBe(204);
      await host.give(tab, person);
      expect(await page.evaluate(async () => {
        const file = document.querySelector("input")!.files![0]!;
        return [file.name, await file.text()];
      })).toEqual(["notes.txt", "hello world"]);
    } finally {
      await host.leave(person);
      await agent.close();
    }
  }, 60_000);

  it("lets a frame of another site the held page opens run, though its agent's other commands wait", async () => {
    const agent = await chromium.connectOverCDP(`http://127.0.0.1:${host.door.address}/${token}`, { timeout: 30_000 });
    const person = {};
    try {
      const page = await agent.contexts()[0]!.newPage();
      await page.goto(`http://127.0.0.1:${site.port}/parent`);
      const tab = (await host.tabs()).find((each) => each.address.endsWith("/parent"))!.id;
      expect(await host.take(tab, person)).toBe(true);
      const ran = new Promise<void>((done) => { frameScript = done; });
      const click = { kind: "mouse", x: 0.5, y: 0.5, button: "left", clicks: 1, modifiers: 0 } as const;
      await host.input(tab, person, { ...click, type: "pressed" });
      await host.input(tab, person, { ...click, type: "released" });
      let timer: ReturnType<typeof setTimeout> | undefined;
      const stuck = new Promise<"stuck">((given) => { timer = setTimeout(() => given("stuck"), 10_000); });
      expect(await Promise.race([ran.then(() => "ran" as const), stuck])).toBe("ran");
      clearTimeout(timer);
    } finally {
      frameScript = null;
      await host.leave(person);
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

describe("a file chooser's files", () => {
  it("takes one file where the page asked for one, and at most 200 MB in all", () => {
    const folder = mkdtempSync(join(tmpdir(), "ovis-browser-chooser-"));
    try {
      const chooser = new Chooser(1, false, folder);
      expect(chooser.write(0, "a.txt", 0, new Uint8Array(1))).toBeNull();
      expect(chooser.write(1, "b.txt", 0, new Uint8Array(1))).toBe("too_many");
      expect(chooser.write(0, "a.txt", 1, new Uint8Array(MAX_UPLOAD_BYTES))).toBe("too_large");
      expect(chooser.paths([1])).toHaveLength(1);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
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

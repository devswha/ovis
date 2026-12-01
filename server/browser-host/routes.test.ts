import { describe, expect, it } from "bun:test";
import type { ServerBrowser } from "./host.ts";
import type { ChromeDownloadState } from "../../shared/protocol.ts";
import { type ChromeDownloadService, handleServerBrowserRequest, SERVER_BROWSER_CHROME } from "./routes.ts";

const browser = (enabled: boolean) => ({
  enabled,
  tabs: async () => [{ id: "T1", title: "Shop", address: "https://shop.example/", owner: "p1", agent: "claude" }],
  picture: async (id: string) => id === "T1" ? new Blob([new Uint8Array([0xff, 0xd8])], { type: "image/jpeg" }) : null,
}) as unknown as ServerBrowser;
const get = (path: string, from: ServerBrowser | null, method = "GET") => handleServerBrowserRequest(new Request(`http://pc${path}`, { method }), path, from);

describe("the server browser's cards over HTTP", () => {
  it("answers with the agents' tabs and a tab's picture, never cached", async () => {
    const listed = await get("/api/browser/tabs", browser(true));
    expect(await listed.json()).toEqual({ tabs: [{ id: "T1", title: "Shop", address: "https://shop.example/", owner: "p1", agent: "claude" }] });
    expect(listed.headers.get("cache-control")).toBe("no-store");
    const picture = await get("/api/browser/tabs/T1/picture", browser(true));
    expect(picture.headers.get("content-type")).toBe("image/jpeg");
    expect([...new Uint8Array(await picture.arrayBuffer())]).toEqual([0xff, 0xd8]);
  });

  it("answers none where the PC runs no browser, or its setting is off, and nothing but reads", async () => {
    expect((await get("/api/browser/tabs", null)).status).toBe(404);
    expect((await get("/api/browser/tabs", browser(false))).status).toBe(404);
    expect((await get("/api/browser/tabs/T2/picture", browser(true))).status).toBe(404);
    expect((await get("/api/browser/tabs/..%2F/picture", browser(true))).status).toBe(404);
    expect((await get("/api/browser/tabs", browser(true), "POST")).status).toBe(405);
  });
});

describe("downloading Chrome for Testing over HTTP", () => {
  const chrome = (owner: boolean, method: string, download: ChromeDownloadService | null) =>
    handleServerBrowserRequest(new Request(`http://pc${SERVER_BROWSER_CHROME}`, { method }), SERVER_BROWSER_CHROME, null, download, owner);
  const service = () => {
    let started = 0;
    return { get started() { return started; }, state: { state: "idle" } as ChromeDownloadState, start: async () => { started += 1; } };
  };

  it("tells any device of the PC how it goes, and starts it for the PC's owner only", async () => {
    const download = service();
    expect(await (await chrome(false, "GET", download)).json()).toEqual({ state: "idle" });
    expect((await chrome(false, "POST", download)).status).toBe(403);
    expect(download.started).toBe(0);
    expect((await chrome(true, "POST", download)).status).toBe(202);
    expect(download.started).toBe(1);
    expect((await chrome(true, "DELETE", download)).status).toBe(405);
  });

  it("offers none where the PC has a browser of its own", async () => {
    expect((await chrome(true, "POST", null)).status).toBe(404);
  });
});

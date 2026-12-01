import { describe, expect, it } from "bun:test";
import { ChromePipe, chromeProgram } from "./chrome.ts";
import { processRows, treeMemory } from "./host.ts";

/** where each system keeps Chrome or Edge, as a server finds the one its PC has (chrome.ts chromeProgram) */
describe("the Chrome or Edge a server finds on its PC", () => {
  const found = (platform: string, env: Record<string, string | undefined>, files: string[]) => chromeProgram(platform, env, (file) => files.includes(file));

  it("finds a Mac's Chrome, else its Edge, in /Applications or the user's own ~/Applications", () => {
    const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
    const edge = "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge";
    const own = "/Users/ea/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
    expect(found("darwin", { HOME: "/Users/ea" }, [edge, chrome])).toBe(chrome);
    expect(found("darwin", { HOME: "/Users/ea" }, [edge])).toBe(edge);
    expect(found("darwin", { HOME: "/Users/ea" }, [own])).toBe(own);
    expect(found("darwin", { HOME: "/Users/ea" }, [])).toBeNull();
  });

  it("finds Windows' Chrome per user or for every user, else the Edge every Windows has", () => {
    const env = { LOCALAPPDATA: "C:\\Users\\ea\\AppData\\Local", PROGRAMFILES: "C:\\Program Files", "PROGRAMFILES(X86)": "C:\\Program Files (x86)" };
    const edge = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
    const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
    const mine = "C:\\Users\\ea\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe";
    expect(found("win32", env, [edge])).toBe(edge);
    expect(found("win32", env, [edge, chrome])).toBe(chrome);
    expect(found("win32", env, [edge, chrome, mine])).toBe(mine);
    expect(found("win32", {}, [edge])).toBeNull();
  });

  it("says the one it found cannot start when it is gone by then, and the server goes on", async () => {
    await expect(ChromePipe.start({ program: "/no/such/chrome", profile: "/no/such/profile", proxyPort: 1 })).rejects.toThrow(/did not start/);
  });

  it("finds Linux's by the PATH the server was started with", () => {
    expect(found("linux", { PATH: "/opt/x:/usr/bin" }, ["/usr/bin/chromium", "/usr/bin/google-chrome-stable"])).toBe("/usr/bin/google-chrome-stable");
    expect(found("freebsd", { PATH: "/usr/bin" }, ["/usr/bin/chromium"])).toBeNull();
  });
});

describe("the memory of a browser's processes", () => {
  it("sums the browser and every process below it, from a Mac's ps (KiB) or Windows' list (bytes)", () => {
    const ps = "  100     1  1000\n  101   100   500\n  102   101   250\n  200     1  9999\n";
    expect(treeMemory(100, processRows(ps, 1024))).toBe(1750 * 1024);
    expect(treeMemory(101, processRows("100 1 10\r\n101 100 20\r\n102 101 30\r\n", 1))).toBe(50);
    expect(treeMemory(300, processRows(ps, 1024))).toBeNull();
  });
});

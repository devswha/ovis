import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { act } from "react";

import type { ProviderUsage } from "../../shared/protocol.ts";
import { openPage, type Page } from "../lib/page.fixture.ts";
import { SettingsProvider } from "../lib/settings.ts";
import { SETTINGS_STORAGE_KEY } from "../lib/themeBoot.ts";
import { UsageMeters, UsageWindowRows } from "./UsageMeters.tsx";

const HOUR = 3600_000;

describe("UsageWindowRows", () => {
  let page: Page;

  beforeEach(() => {
    page = openPage();
  });

  afterEach(async () => {
    await page.close();
  });

  const provider = (now: number): ProviderUsage => ({
    id: "codex",
    key: "codex:work",
    account: "dev@example.com",
    plan: "pro",
    problem: null,
    checked_at: new Date(now).toISOString(),
    windows: [
      { kind: "session", scope: "GPT-5.3-Codex-Spark", used_percent: 22, resets_at: new Date(now + 2 * HOUR).toISOString(), starts_at: null },
      { kind: "week", scope: null, used_percent: 84, resets_at: null, starts_at: null },
    ],
    credits: { kind: "balance", balance: 1232, unlimited: false },
    resets: { available: 1, expires_at: new Date(now + 30 * HOUR).toISOString() },
  });

  it("tags .usage-rows with the count mode and keeps child order stable across windows, credits, and limit resets", async () => {
    const now = Date.now();
    await page.render(<SettingsProvider><UsageWindowRows usage={provider(now)} now={now} count="left" /></SettingsProvider>);

    const rowsWrap = page.one<HTMLElement>(".usage-rows");
    expect(rowsWrap.dataset.usageCount).toBe("left");
    const rows = [...rowsWrap.querySelectorAll<HTMLElement>(".usage-row")];
    expect(rows).toHaveLength(4);
    expect([...rows[0]!.children].map((child) => child.className)).toEqual(["usage-row-label", "usage-row-reset", "usage-row-value", "usage-bar"]);
    expect([...rows[1]!.children].map((child) => child.className)).toEqual(["usage-row-label", "usage-row-value", "usage-bar"]);
    expect([...rows[2]!.children].map((child) => child.className)).toEqual(["usage-row-label", "usage-row-value"]);
    expect([...rows[3]!.children].map((child) => child.className)).toEqual(["usage-row-label", "usage-row-reset", "usage-row-value"]);

    await page.render(<SettingsProvider><UsageWindowRows usage={provider(now)} now={now} count="used" /></SettingsProvider>);
    expect(page.one<HTMLElement>(".usage-rows").dataset.usageCount).toBe("used");
    expect(rowsWrap.querySelectorAll(".usage-row-value")[0]!.textContent).toBe("22%");
  });

  it("renders nothing when an account reports no windows, credits, or resets", async () => {
    const empty: ProviderUsage = { id: "claude", key: "claude:empty", account: null, plan: null, problem: "expired", checked_at: null, windows: [] };
    await page.render(<SettingsProvider><UsageWindowRows usage={empty} now={Date.now()} count="left" /></SettingsProvider>);
    expect(page.container.querySelector(".usage-rows")).toBeNull();
  });
});

describe("UsageMeters", () => {
  let page: Page;
  let resizeObserver: PropertyDescriptor | undefined;

  beforeEach(() => {
    page = openPage();
    resizeObserver = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
    Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, value: page.window.ResizeObserver });
  });

  afterEach(async () => {
    try { await page.close(); } finally {
      if (resizeObserver) Object.defineProperty(globalThis, "ResizeObserver", resizeObserver);
      else Reflect.deleteProperty(globalThis, "ResizeObserver");
    }
  });

  it("opens the usage popover with stacked provider rows tagged by the active count mode", async () => {
    const now = Date.now();
    const providers: ProviderUsage[] = [
      { id: "claude", key: "claude:a", account: "a@example.com", plan: "max", problem: null, checked_at: new Date(now).toISOString(), windows: [{ kind: "session", scope: null, used_percent: 4, resets_at: new Date(now + 4 * HOUR).toISOString(), starts_at: null }] },
      { id: "codex", key: "codex:b", account: "b@example.com", plan: "pro", problem: null, checked_at: new Date(now).toISOString(), windows: [{ kind: "session", scope: null, used_percent: 22, resets_at: new Date(now + 2 * HOUR).toISOString(), starts_at: null }] },
      { id: "cursor", key: "cursor:c", account: null, plan: "pro", problem: null, checked_at: new Date(now).toISOString(), windows: [{ kind: "month", scope: null, used_percent: 27, resets_at: new Date(now + 50 * HOUR).toISOString(), starts_at: null }] },
      { id: "copilot", key: "copilot:d", account: "d", plan: "free", problem: null, checked_at: new Date(now).toISOString(), windows: [{ kind: "month", scope: "Chat", used_percent: 0, resets_at: new Date(now + 20 * HOUR).toISOString(), starts_at: null }] },
      { id: "grok", key: "grok:e", account: null, plan: null, problem: null, checked_at: new Date(now).toISOString(), windows: [{ kind: "week", scope: null, used_percent: 10, resets_at: null, starts_at: null }] },
    ];
    let answered!: () => void;
    const answer = new Promise<void>((resolve) => { answered = resolve; });
    page.window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ showUsage: true, usageCount: "left" }));
    const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(Object.assign(async (input: string | URL | Request) => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname === "/api/usage") {
        queueMicrotask(answered);
        return Response.json({ server_time: new Date(now).toISOString(), providers });
      }
      if (url.pathname === "/api/usage/statusline") return Response.json({ supported: false, installed: false });
      throw new Error(`Unexpected request: ${String(input)}`);
    }, { preconnect: globalThis.fetch.preconnect }));

    try {
      await page.render(<SettingsProvider><UsageMeters /></SettingsProvider>);
      await act(async () => { await answer; });

      expect(page.container.querySelectorAll(".usage-chip")).toHaveLength(3);
      expect(page.one(".usage-more").textContent).toBe("+2");

      await act(async () => { page.one<HTMLButtonElement>(".usage-strip").click(); });
      const popover = page.one<HTMLElement>(".usage-popover");
      const groups = [...popover.querySelectorAll<HTMLElement>(".usage-rows")];
      expect(groups).toHaveLength(5);
      expect(groups.every((group) => group.dataset.usageCount === "left")).toBe(true);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

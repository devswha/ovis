import { afterEach, beforeEach, expect, it, mock, spyOn } from "bun:test";
import { Composer } from "../../components/Composer.tsx";
import { openPage, type Page } from "../../lib/page.fixture.ts";
import { SettingsProvider } from "../../lib/settings.ts";
import * as usage from "../../lib/usage.ts";

let page: Page | undefined;
const frameGlobals = ["requestAnimationFrame", "cancelAnimationFrame", "ResizeObserver"] as const;
const saved = new Map<typeof frameGlobals[number], PropertyDescriptor | undefined>();
beforeEach(() => {
  for (const key of frameGlobals) saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
});
afterEach(async () => {
  await page?.close();
  page = undefined;
  mock.restore();
  for (const [key, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  saved.clear();
});

function Pill({ role = "interact", working = false }: { role?: string; working?: boolean }) {
  return <Composer paneId="pi-test" agent="pi" role={role === "observe" ? "observe" : "interact"}
    connected agentStatus={working ? "working" : "idle"} autoFocus={false}
    metadata={{ model: "custom", provider: "openai-codex", reasoning_effort: "high", context: { used: 25000, window: 100000 }, models: [{ id: "provider/custom", name: "Provider model", window: 100000, levels: ["low", "high"], current: true }] }}
    onCommand={() => true} onSend={() => true} onAbort={() => {}} onUploadImage={async () => ""} />;
}

async function draw(enabled: boolean, props: { role?: string; working?: boolean } = {}, contextCircle?: boolean) {
  await page?.close();
  page = openPage("https://ovis.test/");
  Object.defineProperty(globalThis, "requestAnimationFrame", { configurable: true, value: () => 1 });
  Object.defineProperty(globalThis, "cancelAnimationFrame", { configurable: true, value: () => {} });
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, value: page.window.ResizeObserver });
  spyOn(usage, "useUsage").mockReturnValue({
    loading: false, refresh() {},
    report: { providers: [{
      id: "codex", key: "codex", account: null, plan: null, problem: null, checked_at: null,
      windows: [{ kind: "session", scope: null, used_percent: 20, resets_at: null, starts_at: null }],
    }] },
  });
  page.window.localStorage.setItem("ovis:settings", JSON.stringify({ piModelPicker: enabled, language: "en", showUsage: true, contextCircle }));
  await page.render(<SettingsProvider><Pill {...props} /></SettingsProvider>);
  return page.container.innerHTML;
}

it("shows upstream's context ring by default and honors a saved choice to hide it", async () => {
  expect(await draw(false)).toContain('class="composer-context');
  expect(await draw(false, {}, false)).not.toContain('class="composer-context');
});

it("keeps the display-only upstream pill when disabled or observing", async () => {
  for (const markup of [await draw(false), await draw(true, { role: "observe" })]) {
    expect(markup).toContain('class="composer-model is-id"');
    expect(markup).toContain('class="composer-usage"');
    expect(markup).not.toContain("composer-pill-menu");
  }
});

it("enables the Pi picker only while idle and keeps usage inside the pill", async () => {
  const idle = await draw(true);
  expect(idle).toContain("Provider model");
  expect(idle).toContain('aria-haspopup="menu"');
  expect(idle).not.toMatch(/<button[^>]*composer-pill-menu[^>]*disabled/);
  expect(idle).toMatch(/class="composer-pill"[^>]*>.*class="composer-usage"/);
  expect(await draw(true, { working: true })).toMatch(/<button[^>]*composer-pill-menu[^>]*disabled/);
});

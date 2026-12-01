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

function Pill({ role = "interact" }: { role?: string }) {
  return <Composer paneId="pi-test" agent="pi" role={role === "observe" ? "observe" : "interact"}
    connected agentStatus="idle" autoFocus={false}
    metadata={{ model: "custom", provider: "openai-codex", reasoning_effort: "high", context: { used: 25000, window: 100000 }, models: [{ id: "provider/custom", name: "Provider model", window: 100000, levels: ["low", "high"], current: true }] }}
    onSend={() => true} onAbort={() => {}} onUploadImage={async () => ""} />;
}

async function draw(saved: Record<string, unknown>, props: { role?: string } = {}) {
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
  page.window.localStorage.setItem("ovis:settings", JSON.stringify({ language: "en", showUsage: true, ...saved }));
  await page.render(<SettingsProvider><Pill {...props} /></SettingsProvider>);
  return page.container.innerHTML;
}

it("shows upstream's context ring by default and honors a saved choice to hide it", async () => {
  expect(await draw({})).toContain('class="composer-context');
  expect(await draw({ contextCircle: false })).not.toContain('class="composer-context');
});

it("keeps upstream's pill on a pi pane whatever an old picker setting saved", async () => {
  for (const markup of [await draw({}), await draw({ piModelPicker: true }), await draw({ composerExtras: true }), await draw({ piModelPicker: true }, { role: "observe" })]) {
    expect(markup).toContain('class="composer-model is-id"');
    expect(markup).toMatch(/class="composer-pill"[^>]*>.*class="composer-context.*class="composer-usage"/);
    expect(markup).not.toContain("composer-pill-menu");
    expect(markup).not.toContain("Provider model");
  }
});

import { expect, it } from "bun:test";
import { act } from "react";

import { KeyBarNewKey } from "../../components/KeyBarNewKey.tsx";
import { type KeyBarItem } from "../../lib/keyBar.ts";
import { openPage } from "../../lib/page.fixture.ts";
import { loadSettings, saveSettings, SettingsProvider } from "../../lib/settings.ts";

it("keeps the legacy fork bar while a fresh device starts on Lean", async () => {
  const page = openPage();
  try {
    expect(loadSettings().keyBarItems).toContainEqual({ type: "panel", panel: "arrows" });
    page.window.localStorage.setItem("ovis:settings", JSON.stringify({ followOmarchy: true }));
    const { keyBarItems } = loadSettings();
    expect(keyBarItems).toContainEqual({ type: "key", key: "ArrowLeft" });
    expect(keyBarItems).toContainEqual({ type: "modifier", modifier: "super" });
    expect(keyBarItems).toContainEqual({ type: "control", control: "direct" });
    expect(keyBarItems).not.toContainEqual({ type: "panel", panel: "arrows" });
  } finally {
    await page.close();
  }
});

it.each([false, true])("offers Super in custom chords with Computer view set to %s", async (computerView) => {
  const page = openPage();
  const press = (button: HTMLElement) => act(async () => button.click());
  const observer = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, value: page.window.ResizeObserver });
  try {
    saveSettings({ ...loadSettings(), language: "en", computerView });
    const add = (item: KeyBarItem) => {
      const settings = loadSettings();
      saveSettings({ ...settings, keyBarItems: [...settings.keyBarItems, item] });
    };
    await page.render(<SettingsProvider><KeyBarNewKey taken={new Set()} onAdd={add} /></SettingsProvider>);
    const button = (label: string) => [...page.container.querySelectorAll<HTMLButtonElement>("button")]
      .find((candidate) => candidate.textContent === label);
    await press(button("Custom combination")!);
    const superKey = button("Super");
    expect(superKey !== undefined).toBe(computerView);
    if (superKey) {
      await press(superKey);
      await press(button("Add combination")!);
      expect(loadSettings().keyBarItems).toContainEqual({
        type: "key", key: "ArrowLeft", modifiers: { ctrl: false, alt: false, shift: false, super: true },
      });
    }
  } finally {
    try { await page.close(); }
    finally {
      if (observer) Object.defineProperty(globalThis, "ResizeObserver", observer);
      else Reflect.deleteProperty(globalThis, "ResizeObserver");
    }
  }
});

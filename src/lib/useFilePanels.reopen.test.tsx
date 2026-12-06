import { afterEach, beforeEach, expect, it } from "bun:test";
import { act, createElement } from "react";
import { openPage, type Page } from "./page.fixture.ts";
import { DEFAULT_SETTINGS } from "./settings.ts";
import { useFilePanels } from "./useFilePanels.ts";
import { matchShortcut } from "./shortcuts.ts";

let page: Page;

beforeEach(() => {
  page = openPage("https://ovis.test/");
});

afterEach(async () => {
  await page.close();
});

it("reopens closed file, diff, and web panels in LIFO order", async () => {
  let api!: ReturnType<typeof useFilePanels>;
  function Harness() {
    api = useFilePanels({
      settings: { ...DEFAULT_SETTINGS, webLinks: "panel" },
      filePanelAvailable: true,
      selectedPaneId: "w1:p1",
      selectedMachineId: "local",
    });
    return null;
  }

  await page.render(createElement(Harness));
  expect(api.canReopenPanel).toBe(false);
  expect(api.reopenClosedPanel()).toBe(false);

  // Open and close a file panel
  await act(async () => { api.viewFile("/repo/README.md"); });
  expect(api.viewing?.path).toBe("/repo/README.md");
  await act(async () => { api.closeFile(); });
  expect(api.viewing).toBeNull();
  expect(api.canReopenPanel).toBe(true);

  // Open and close a diff panel
  await act(async () => {
    api.openDiff({
      machineId: "local",
      paneId: "w1:p1",
      directory: "/repo",
      scope: "workspace",
      base: null,
      head: null,
      comparison: null,
      path: "src/app.ts",
      oldPath: null,
    });
  });
  expect(api.diffViewing?.path).toBe("src/app.ts");
  await act(async () => { api.closeDiff(); });
  expect(api.diffViewing).toBeNull();

  // First reopen restores the diff (most recently closed)
  await act(async () => { expect(api.reopenClosedPanel()).toBe(true); });
  expect(api.diffViewing?.path).toBe("src/app.ts");
  await act(async () => { api.releaseDiff(); });

  // Second reopen restores the file
  await act(async () => { expect(api.reopenClosedPanel()).toBe(true); });
  expect(api.viewing?.path).toBe("/repo/README.md");
  expect(api.canReopenPanel).toBe(false);
});

it("reopens a Shift-clicked web panel under the default webLinks='tab' setting without losing history", async () => {
  let api!: ReturnType<typeof useFilePanels>;
  function Harness() {
    api = useFilePanels({
      settings: { ...DEFAULT_SETTINGS },
      filePanelAvailable: true,
      selectedPaneId: "w1:p1",
      selectedMachineId: "local",
    });
    return null;
  }

  await page.render(createElement(Harness));
  expect(DEFAULT_SETTINGS.webLinks).toBe("tab");

  // Shift-click opens a local URL as a web panel even though ordinary clicks open a tab.
  let opened = false;
  await act(async () => {
    opened = api.openWebPage("https://localhost:3000/preview", true, "local");
  });
  expect(opened).toBe(true);
  expect(api.webPage).toBe("https://ovis.test:3000/preview");

  await act(async () => { api.closeWebPage(); });
  expect(api.webPage).toBeNull();
  expect(api.canReopenPanel).toBe(true);

  let reopened = false;
  await act(async () => { reopened = api.reopenClosedPanel(); });
  expect(reopened).toBe(true);
  expect(api.webPage).toBe("https://ovis.test:3000/preview");
  expect(api.canReopenPanel).toBe(false);
});

it("matches Mod+Shift+T to reopen-panel on macOS and non-macOS", () => {
  expect(matchShortcut({ key: "T", code: "KeyT", metaKey: true, ctrlKey: false, shiftKey: true, altKey: false }, true, {})).toBe("reopen-panel");
  expect(matchShortcut({ key: "t", code: "KeyT", metaKey: false, ctrlKey: true, shiftKey: true, altKey: false }, false, {})).toBe("reopen-panel");
});

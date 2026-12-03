import { expect, it } from "bun:test";
import { createElement } from "react";

import { Turn } from "../../components/ChatTurn.tsx";
import { SentWaitingList } from "../../components/SentWaiting.tsx";
import { imageMention } from "../../lib/compose.ts";
import { openPage } from "../../lib/page.fixture.ts";
import { SettingsProvider } from "../../lib/settings.ts";
import { storeSelection } from "../../lib/useSplitView.ts";

// Upstream's f4da96f94 replaced the fork's image labels: on a device that used the fork before, as on a new
// one, only an upload becomes a chip and a path typed by hand stays as typed.
it.each(["saved fork settings", "a previous connection", "a remembered pane"])("labels only uploads on a device with %s", async (previous) => {
  const page = openPage();
  try {
    if (previous === "saved fork settings") page.window.localStorage.setItem("ovis:fork-settings", JSON.stringify({ chatMotion: true, squareCorners: true }));
    else if (previous === "a previous connection") page.window.localStorage.setItem("ovis:pi-receipt-resume", "d8e53d4d-4819-4a3e-a049-ada6b5289c35");
    else storeSelection("local", "w1:p1");
    const typed = "/home/me/typed.png";
    const upload = "/work/.ovis/shot-20261202-080100-0a1b2c3e.png";
    const text = `Compare ${imageMention(typed)}with ${imageMention(upload)}`;
    await page.render(createElement(SettingsProvider, null, <>
      <Turn paneId="w1:p1" turn={{ role: "user", ts: null, parts: [{ kind: "text", text }] }} rowKey="turn:1" live={false} waiting={false} showThinking={false} />
      <SentWaitingList sends={[{ id: 1, pane: "w1:p1", text, at: Date.now(), after: null }]} />
    </>));
    const labels = [...page.container.querySelectorAll(".markdown-image-chip")].map((chip) => chip.textContent);
    expect(labels).toEqual(["[Image #2]", "[Image #2]"]);
    expect(page.container.textContent).toContain(typed);
  } finally {
    await page.close();
  }
});

import { expect, it } from "bun:test";
import { createElement } from "react";

import { SentWaitingList } from "../../components/SentWaiting.tsx";
import { openPage } from "../../lib/page.fixture.ts";
import { WAITING_HINT_MS } from "../../lib/sentWaiting.ts";
import { SettingsProvider } from "../../lib/settings.ts";

// The fork's send without a jump: a waiting message keeps its meta row from the start, as tall as the turn's,
// and the late clock appears inside it later.
it("reserves the meta row of a waiting message before its late clock shows", async () => {
  const page = openPage();
  try {
    const now = Date.now();
    await page.render(createElement(SettingsProvider, null, <SentWaitingList sends={[
      { id: 1, pane: "w1:p1", text: "just sent", at: now, after: null },
      { id: 2, pane: "w1:p1", text: "sent a while ago", at: now - WAITING_HINT_MS, after: null },
    ]} />));
    const meta = [...page.container.querySelectorAll(".chat-turn-waiting .chat-user-row > .chat-turn-meta")];
    expect(meta.map((row) => row.querySelector(".chat-sent-late") !== null)).toEqual([false, true]);
  } finally {
    await page.close();
  }
});

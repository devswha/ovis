import { describe, expect, it } from "bun:test";
import type { ConversationTurn } from "../../shared/protocol.ts";
import {
  applyConversationDelta,
  matchesAbsorbedStreamText,
  mergeLiveStreamTurns,
  reconcileLiveStreamOverlay,
} from "./conversationStream.ts";

describe("conversationStream", () => {
  it("accumulates live text and thinking deltas and holds settling preview on final reset", () => {
    let overlay = applyConversationDelta(null, { type: "conversation-delta", pane_id: "p1", kind: "thinking", delta: "Inspecting " }, { historyId: "h1", turnCount: 1 });
    overlay = applyConversationDelta(overlay, { type: "conversation-delta", pane_id: "p1", kind: "thinking", delta: "diff..." }, { historyId: "h1", turnCount: 1 });
    overlay = applyConversationDelta(overlay, { type: "conversation-delta", pane_id: "p1", kind: "text", delta: "Hello " }, { historyId: "h1", turnCount: 1 });
    overlay = applyConversationDelta(overlay, { type: "conversation-delta", pane_id: "p1", kind: "text", delta: "world!" }, { historyId: "h1", turnCount: 1 });

    expect(overlay).toEqual({
      historyId: "h1",
      baseTurnCount: 1,
      text: "Hello world!",
      thinking: "Inspecting diff...",
      textItemId: undefined,
      thinkingItemId: undefined,
      settling: false,
    });

    const settling = applyConversationDelta(overlay, { type: "conversation-delta", pane_id: "p1", reset: true, final: true }, { historyId: "h1", turnCount: 1 });
    expect(settling?.settling).toBe(true);
    expect(settling?.text).toBe("Hello world!");

    const cleared = applyConversationDelta(settling, { type: "conversation-delta", pane_id: "p1", reset: true }, { historyId: "h1", turnCount: 1 });
    expect(cleared).toBeNull();
  });

  it("appends a synthetic live assistant turn after a user turn or completed assistant turn, and extends an active assistant turn in place", () => {
    const userTurn: ConversationTurn = { role: "user", ts: "2026-01-01T00:00:00Z", parts: [{ kind: "text", text: "Hi" }] };
    const overlay = applyConversationDelta(null, { type: "conversation-delta", pane_id: "p1", kind: "text", delta: "Streaming reply" }, { historyId: "h1", turnCount: 1 });

    const afterUser = mergeLiveStreamTurns([userTurn], overlay, null);
    expect(afterUser.syntheticAssistant).toBe(true);
    expect(afterUser.turns).toHaveLength(2);
    expect(afterUser.turns[1]).toEqual({
      role: "assistant",
      ts: null,
      parts: [{ kind: "text", text: "Streaming reply" }],
    });

    const completedAssistant: ConversationTurn = {
      role: "assistant",
      ts: "2026-01-01T00:00:01Z",
      end_ts: "2026-01-01T00:00:02Z",
      parts: [{ kind: "text", phase: "final_answer", text: "Earlier answer." }],
    };
    const afterCompleted = mergeLiveStreamTurns([userTurn, completedAssistant], overlay, null);
    expect(afterCompleted.syntheticAssistant).toBe(true);
    expect(afterCompleted.turns).toHaveLength(3);

    const activeAssistant: ConversationTurn = {
      role: "assistant",
      ts: "2026-01-01T00:00:03Z",
      parts: [{ kind: "text", text: "Stream" }],
    };
    const extended = mergeLiveStreamTurns([userTurn, activeAssistant], overlay, null);
    expect(extended.syntheticAssistant).toBe(false);
    expect(extended.turns).toHaveLength(2);
    expect(extended.turns[1]!.parts).toEqual([{ kind: "text", text: "Streaming reply" }]);
  });

  it("keeps settling overlay until the authoritative transcript catches up, then absorbs text to prevent double reveal", () => {
    let overlay = applyConversationDelta(null, { type: "conversation-delta", pane_id: "p1", kind: "text", delta: "All 12 tests pass." }, { historyId: "h1", turnCount: 1 });
    overlay = applyConversationDelta(overlay, { type: "conversation-delta", pane_id: "p1", reset: true, final: true }, { historyId: "h1", turnCount: 1 });

    const userOnly: ConversationTurn[] = [{ role: "user", ts: "2026-01-01T00:00:00Z", parts: [{ kind: "text", text: "Run tests" }] }];
    const stillWaiting = reconcileLiveStreamOverlay(overlay, { historyId: "h1", turns: userOnly, liveStatus: true });
    expect(stillWaiting.overlay).toBe(overlay);
    expect(stillWaiting.absorbedText).toBeNull();

    const landed: ConversationTurn[] = [
      ...userOnly,
      { role: "assistant", ts: "2026-01-01T00:00:01Z", end_ts: "2026-01-01T00:00:02Z", parts: [{ kind: "text", phase: "final_answer", text: "All 12 tests pass." }] },
    ];
    const settled = reconcileLiveStreamOverlay(overlay, { historyId: "h1", turns: landed, liveStatus: false });
    expect(settled.overlay).toBeNull();
    expect(settled.absorbedText).toBe("All 12 tests pass.");
    expect(matchesAbsorbedStreamText("All 12 tests pass.", settled.absorbedText)).toBe(true);
    expect(matchesAbsorbedStreamText("A completely unrelated answer.", settled.absorbedText)).toBe(false);
  });
});

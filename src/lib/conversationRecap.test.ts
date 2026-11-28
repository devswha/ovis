import { describe, expect, test } from "bun:test";
import type { ConversationTurn } from "../../shared/protocol.ts";
import { firstMessageFault } from "../../shared/launch-rules.ts";
import { conversationRecap } from "./conversationRecap.ts";

const turn = (role: ConversationTurn["role"], ...parts: ConversationTurn["parts"]): ConversationTurn => ({ role, ts: null, parts });
const text = (value: string) => ({ kind: "text" as const, text: value });

describe("conversationRecap", () => {
  test("carries what was said, in order, under a header naming the agent it came from", () => {
    const recap = conversationRecap([
      turn("user", text("Rename the config loader")),
      turn("assistant", { kind: "thinking", text: "plan it" }, { kind: "tool", name: "Edit", summary: "src/config.ts", input: "{}", output: "ok" }, text("Renamed it to loadConfig.")),
    ], "Claude Code");
    expect(recap).toBe("Continuing from a Claude Code session in this folder. Recent conversation:\n\nUser:\nRename the config loader\n\nAssistant:\nRenamed it to loadConfig.");
    expect(firstMessageFault(recap, "codex")).toBeNull();
  });

  test("keeps the newest turns that fit, and the end of the one cut, within the first message's limit", () => {
    const turns = [turn("user", text(`old ${"a".repeat(300)}`)), turn("assistant", text(`middle ${"b".repeat(300)} end-of-middle`)), turn("user", text("newest question"))];
    const recap = conversationRecap(turns, "Codex", 240)!;
    expect(recap.length).toBeLessThanOrEqual(240);
    expect(recap).not.toContain("old ");
    expect(recap).toContain("Assistant:\n…");
    expect(recap).toMatch(/end-of-middle\n\nUser:\nnewest question$/);
  });

  test("drops control characters a queued message may not carry, and says nothing for a conversation with no words", () => {
    const recap = conversationRecap([turn("assistant", text("done\u001b[31m red\u0007"))], "OmO")!;
    expect(recap.endsWith("Assistant:\ndone[31m red")).toBe(true);
    expect(firstMessageFault(recap, "claude")).toBeNull();
    expect(conversationRecap([turn("assistant", { kind: "thinking", text: "hmm" }), turn("user", text("  "))], "OmO")).toBeNull();
    expect(conversationRecap([], "OmO")).toBeNull();
  });
});

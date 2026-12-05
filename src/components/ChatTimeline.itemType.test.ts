import { describe, expect, it } from "bun:test";
import type { ConversationTurn } from "../../shared/protocol.ts";
import { getItemType, type ChatTimelineRow } from "./ChatTimeline.tsx";

const row = (turn?: ConversationTurn | null): ChatTimelineRow => ({
  key: "k1",
  beforeUser: false,
  turn,
});

describe("ChatTimeline getItemType", () => {
  it("classifies rows without turns, outcome rows, and user turns", () => {
    expect(getItemType({ key: "k0", beforeUser: false })).toBe("default");
    expect(getItemType(row(null))).toBe("outcome");
    expect(getItemType(row({ role: "user", ts: null, parts: [{ kind: "text", text: "hi" }] }))).toBe("user");
  });

  it("buckets assistant turns by approximate text length and presence of work parts", () => {
    const shortPlain = row({ role: "assistant", ts: null, parts: [{ kind: "text", text: "ok" }] });
    const mediumPlain = row({ role: "assistant", ts: null, parts: [{ kind: "text", text: "a".repeat(300) }] });
    const longPlain = row({ role: "assistant", ts: null, parts: [{ kind: "text", text: "a".repeat(1500) }] });
    const shortTool = row({
      role: "assistant",
      ts: null,
      parts: [
        { kind: "tool", name: "Bash", summary: "ls", input: "", output: "ok" },
        { kind: "text", text: "Done." },
      ],
    });
    const longThinking = row({
      role: "assistant",
      ts: null,
      parts: [
        { kind: "thinking", text: "reasoning..." },
        { kind: "text", text: "b".repeat(1400) },
      ],
    });

    expect(getItemType(shortPlain)).toBe("agent:0:0");
    expect(getItemType(mediumPlain)).toBe("agent:1:0");
    expect(getItemType(longPlain)).toBe("agent:2:0");
    expect(getItemType(shortTool)).toBe("agent:0:1");
    expect(getItemType(longThinking)).toBe("agent:2:1");
  });
});

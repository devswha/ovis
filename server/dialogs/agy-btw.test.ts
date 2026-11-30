import { describe, expect, it } from "bun:test";
import { parseAgyBtw } from "./agy.ts";
import { parseInteractivePrompt } from "../prompt.ts";
import { KEY, parsedByPublicPrompt } from "./shared.ts";

describe("parseAgyBtw", () => {
  it("reads an answered /btw card as a markdown prompt with Dismiss and unwraps paragraphs", () => {
    const screen = [
      "  ╭─ /btw · Side question ─────────────────────────────────────────╮",
      "  │ Q: is the retry test flaky on CI too?                          │",
      "  │                                                                │",
      "  │ Yes — CI saw the same flake twice on Ubuntu runners last week  │",
      "  │ when `Math.random()` returned > 0.94 on two retries in a row.  │",
      "  │                                                                │",
      "  │ Called 1 tool (search_logs) · Not added to main conversation   │",
      "  │                                                                │",
      "  │ Esc to dismiss · Tab to expand · ↑/↓ scroll                    │",
      "  ╰────────────────────────────────────────────────────────────────╯",
      "────────────────────────────────────────────────────────────────────",
      ">",
      "────────────────────────────────────────────────────────────────────",
      "? for shortcuts                              Gemini 3.8 Flash · high",
    ].join("\n");

    const parsed = parseAgyBtw(screen);
    expect(parsed).not.toBeNull();
    expect(parsed?.responder).toBe("agy-btw");
    expect(parsed?.title).toBe("Side question");
    expect(parsed?.question).toBe("is the retry test flaky on CI too?");
    expect(parsed?.text_format).toBe("markdown");
    expect(parsed?.body).toBe(
      "Yes — CI saw the same flake twice on Ubuntu runners last week when `Math.random()` returned > 0.94 on two retries in a row.\n\nCalled 1 tool (search_logs) · Not added to main conversation",
    );
    expect(parsed?.options.map((o) => o.label)).toEqual(["Dismiss", "Expand"]);
    expect(parsed?.optionSteps).toEqual([[{ keys: [KEY.escape] }], [{ keys: [KEY.tab] }]]);
    expect(parsed?.rejectWithEscapeIndex).toBe(0);

    const viaRegistry = parseInteractivePrompt("agy", screen);
    expect(viaRegistry).not.toBeNull();
    expect(parsedByPublicPrompt.get(viaRegistry!)?.responder).toBe("agy-btw");
  });

  it("reads a streaming /btw card with Cancel action", () => {
    const screen = [
      "  ╭─ /btw · Side question ───────────────────────╮",
      "  │ Q: does this break mobile?                   │",
      "  │                                              │",
      "  │ Thinking... (Enter/Esc to cancel)            │",
      "  ╰──────────────────────────────────────────────╯",
    ].join("\n");

    const parsed = parseAgyBtw(screen);
    expect(parsed).not.toBeNull();
    expect(parsed?.question).toBe("does this break mobile?");
    expect(parsed?.body).toBe("Thinking…");
    expect(parsed?.options.map((o) => o.label)).toEqual(["Cancel"]);
    expect(parsed?.optionSteps).toEqual([[{ keys: [KEY.escape] }]]);
  });

  it("supports history count and ←/→ navigation hints", () => {
    const screen = [
      "  ╭─ /btw (1/2) ─────────────────────────────────╮",
      "  │ Q: what port does the relay use?             │",
      "  │                                              │",
      "  │ Port 8787 by default.                        │",
      "  │                                              │",
      "  │ ←/→ navigate · Tab to collapse · Esc to dismiss │",
      "  ╰──────────────────────────────────────────────╯",
    ].join("\n");

    const parsed = parseAgyBtw(screen);
    expect(parsed).not.toBeNull();
    expect(parsed?.title).toBe("Side question (1/2)");
    expect(parsed?.can_step_back).toBe(true);
    expect(parsed?.can_step_next).toBe(true);
    expect(parsed?.options.map((o) => o.label)).toEqual(["Dismiss", "Collapse"]);
  });

  it("ignores a stale /btw card above a shell prompt", () => {
    const screen = [
      "  ╭─ /btw · Side question ───────────────────────╮",
      "  │ Q: old question                              │",
      "  │ old answer                                   │",
      "  │ Esc to dismiss                               │",
      "  ╰──────────────────────────────────────────────╯",
      "user@host ~/repo $ git status",
      "On branch main",
    ].join("\n");

    expect(parseAgyBtw(screen)).toBeNull();
  });
});

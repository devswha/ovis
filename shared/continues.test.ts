import { describe, expect, it } from "bun:test";
import { canContinueAgent, continuesTargetForAgent, filterContinueTargets } from "./continues.ts";

describe("continues agent mapping", () => {
  it("maps Ovis agent kinds to continues target names and rejects unsupported kinds", () => {
    expect(continuesTargetForAgent("claude")).toBe("claude");
    expect(continuesTargetForAgent("codex")).toBe("codex");
    expect(continuesTargetForAgent("agy")).toBe("antigravity");
    expect(continuesTargetForAgent("dsh-tui")).toBe("dsh");
    expect(continuesTargetForAgent("dsh")).toBe("dsh");
    expect(continuesTargetForAgent("qwen")).toBe("qwen-code");
    expect(continuesTargetForAgent("qwen-code")).toBe("qwen-code");
    expect(continuesTargetForAgent("caveman-code")).toBe("caveman");
    expect(continuesTargetForAgent("caveman")).toBe("caveman");
    expect(continuesTargetForAgent("cmd")).toBe("cmd");
    expect(continuesTargetForAgent("grok")).toBe("grok");
    expect(continuesTargetForAgent("devin")).toBe("devin");
    expect(continuesTargetForAgent("copilot")).toBe("copilot");
    expect(continuesTargetForAgent("opencode")).toBe("opencode");
    expect(continuesTargetForAgent("gemini")).toBe("gemini");

    expect(continuesTargetForAgent("omp")).toBeNull();
    expect(continuesTargetForAgent("omo")).toBeNull();
    expect(continuesTargetForAgent("gjc")).toBeNull();
    expect(continuesTargetForAgent("pi")).toBeNull();
    expect(continuesTargetForAgent("hermes")).toBeNull();
    expect(continuesTargetForAgent("letta")).toBeNull();
    expect(continuesTargetForAgent("")).toBeNull();
    expect(continuesTargetForAgent(null)).toBeNull();

    expect(canContinueAgent("agy")).toBe(true);
    expect(canContinueAgent("omp")).toBe(false);
  });

  it("filters out the source agent (and aliases), unsupported agents, and uninstalled targets", () => {
    const agents = [
      { kind: "claude", label: "Claude Code", installed: true },
      { kind: "codex", label: "Codex", installed: true },
      { kind: "agy", label: "Antigravity", installed: true },
      { kind: "gemini", label: "Gemini CLI", installed: false },
      { kind: "omp", label: "Oh My Pi", installed: true },
      { kind: "dsh-tui", label: "DeepSeek Harness", installed: true },
      { kind: "qwen", label: "Qwen Code", installed: true },
      { kind: "copilot", label: "GitHub Copilot" },
    ];

    expect(filterContinueTargets(agents, "claude").map((a) => a.kind)).toEqual([
      "codex", "agy", "dsh-tui", "qwen", "copilot",
    ]);
    expect(filterContinueTargets(agents, "dsh").map((a) => a.kind)).toEqual([
      "claude", "codex", "agy", "qwen", "copilot",
    ]);
    expect(filterContinueTargets(agents, "qwen-code").map((a) => a.kind)).toEqual([
      "claude", "codex", "agy", "dsh-tui", "copilot",
    ]);
  });
});

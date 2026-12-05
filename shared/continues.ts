import { labelledAgent } from "./supported-agents.ts";

/**
 * Maps Ovis agent kinds to the target/source names accepted by the `continues` CLI
 * (`continues resume <id> --in <target> --no-tui`).
 */
export const OVIS_TO_CONTINUES: Readonly<Record<string, string>> = {
  claude: "claude",
  codex: "codex",
  copilot: "copilot",
  gemini: "gemini",
  opencode: "opencode",
  droid: "droid",
  cursor: "cursor",
  amp: "amp",
  kiro: "kiro",
  crush: "crush",
  cline: "cline",
  agy: "antigravity",
  kimi: "kimi",
  qwen: "qwen-code",
  "qwen-code": "qwen-code",
  grok: "grok",
  caveman: "caveman",
  "caveman-code": "caveman",
  devin: "devin",
  cmd: "cmd",
  "dsh-tui": "dsh",
  dsh: "dsh",
};

/** Returns the `continues` CLI target name for an Ovis agent kind, or null when unsupported. */
export function continuesTargetForAgent(kind: string | null | undefined): string | null {
  if (!kind) return null;
  const canonical = labelledAgent(kind);
  return canonical && Object.hasOwn(OVIS_TO_CONTINUES, canonical) ? OVIS_TO_CONTINUES[canonical]! : null;
}

/** Whether `continues` supports handing off from or into `kind`. */
export function canContinueAgent(kind: string | null | undefined): boolean {
  return continuesTargetForAgent(kind) !== null;
}

/**
 * Installed agent kinds eligible as "Continue in…" targets for `sourceAgent`:
 * excludes the source agent (including aliases that map to the same continues target)
 * and any agent `continues` does not support or that is not installed.
 */
export function filterContinueTargets<T extends { kind: string; installed?: boolean }>(agents: readonly T[], sourceAgent: string | null | undefined): T[] {
  const sourceTarget = continuesTargetForAgent(sourceAgent);
  return agents.filter((agent) => {
    if (agent.installed === false) return false;
    const target = continuesTargetForAgent(agent.kind);
    if (target === null) return false;
    if (sourceAgent && agent.kind === sourceAgent) return false;
    if (sourceTarget !== null && target === sourceTarget) return false;
    return true;
  });
}

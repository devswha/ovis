/**
 * Claude Code's model and effort in a terminal. Claude takes no change as data, so a change is its own `/model <alias>`
 * or `/effort <level>`, typed by the terminal driver into a pane at rest through the checks a person's task passes
 * (TerminalDriver.command), and it counts only once Claude wrote it back: the model and effort the transcript reader
 * takes from Claude's own answer to the command (conversation-metadata.ts claudeSetting), within CONFIRM_MS. Recorded on
 * Claude Code 2.1.330 in fixtures/claude-model-2.1.330.jsonl, a refusal ("model not changed") included.
 *
 * What it offers is Claude's own list: the `models` of its SDK `initialize` answer (fixtures/claude-initialize-2.1.330.json),
 * asked of a headless Claude that sends no prompt and saves no session, with every hook and MCP server of the user's
 * off (each of them ran otherwise, measured), in the home folder, through hc as Ovis starts every agent. Each model there
 * is named by the alias `/model` takes and by the id the transcript reports (`resolvedModel`), which is the choice's id
 * here, so what the pane reports is what the list checks. Claude's `default` is left out: it runs a model the list names
 * again, and its answer ("Default (recommended)") names no model to confirm.
 */
import { homedir } from "node:os";
import type { PaneModelChoice, PaneModelState } from "../../../shared/pane-model.ts";
import { coreConnection } from "../../herdr-core/runtime.ts";
import { ModelChangeFailed, type ModelChange, type ModelControl, type Refusal } from "./driver.ts";

/** One model of Claude's `initialize` answer, as much of it as is read here. */
export interface ClaudeModelInfo {
  value: string;
  resolvedModel?: string;
  displayName?: string;
  description?: string;
  supportedEffortLevels?: string[];
}

/** how long Claude has to write a change back before the picker says it is not confirmed */
const CONFIRM_MS = 8_000;
const POLL_MS = 250;
/** how long a list Claude gave is kept, and one it did not give: settings or an update may change it */
const KEPT_MS = 10 * 60_000, MISSED_MS = 30_000;
const ASK_SECONDS = 20;

/** why nothing was typed, in the words of the person who picked; the terminal driver's own refusals speak to an agent caller */
const NOT_TYPED: Record<string, string> = {
  busy: "Claude Code is busy: pick again once it is at its prompt",
  waiting_human: "Claude Code waits for an answer in its terminal",
  taken_over: "Claude Code's input box holds text: send or clear it first",
};

/** The name a model is listed by: the head of Claude's description where it names the model ("Opus 5.5 · …"), else its display name. */
function nameOf(model: ClaudeModelInfo, id: string): string {
  const head = model.description?.split(" · ")[0]?.trim();
  const display = model.displayName?.trim();
  return head && display && head.startsWith(display) ? head : display || id;
}

/** The choices of Claude's list, each by the id the transcript reports, with the alias `/model` takes and its levels. */
export function claudeChoices(listed: readonly ClaudeModelInfo[]): Map<string, { choice: PaneModelChoice; alias: string; levels: readonly string[] }> {
  const choices = new Map<string, { choice: PaneModelChoice; alias: string; levels: readonly string[] }>();
  for (const model of listed) {
    const id = model.resolvedModel;
    if (model.value === "default" || !id || choices.has(id)) continue;
    choices.set(id, { choice: { id, label: nameOf(model, id) }, alias: model.value, levels: model.supportedEffortLevels ?? [] });
  }
  return choices;
}

/** The `models` of Claude's answer to `initialize` on stream-json `stdout`, or null where it gave none. */
export function initializeModels(stdout: string): ClaudeModelInfo[] | null {
  for (const line of stdout.split("\n")) {
    let message: unknown;
    try { message = JSON.parse(line); } catch { continue; }
    const answer = message as { type?: unknown; response?: { response?: { models?: unknown } } } | null;
    if (answer?.type !== "control_response") continue;
    const models = answer.response?.response?.models;
    return Array.isArray(models) ? models.filter((model): model is ClaudeModelInfo => typeof model?.value === "string") : null;
  }
  return null;
}

async function askClaude(): Promise<ClaudeModelInfo[] | null> {
  const request = `${JSON.stringify({ type: "control_request", request_id: "ovis-models", request: { subtype: "initialize" } })}\n`;
  const ran = await coreConnection().call("machine.exec", {
    argv: ["claude", "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--no-session-persistence",
      "--strict-mcp-config", "--settings", JSON.stringify({ disableAllHooks: true })],
    cwd: homedir(), input: Buffer.from(request).toString("base64"), timeout: ASK_SECONDS,
  }).catch(() => null);
  return ran && !ran.timed_out ? initializeModels(Buffer.from(ran.stdout, "base64").toString("utf8")) : null;
}

let asked: { at: number; list: Promise<ClaudeModelInfo[] | null> } | null = null;
/** Claude's list, asked once and kept a while (KEPT_MS; a missed answer only MISSED_MS). */
export function claudeModelList(now = Date.now(), ask = askClaude): Promise<ClaudeModelInfo[] | null> {
  if (asked !== null && now - asked.at < KEPT_MS) return asked.list;
  const list: Promise<ClaudeModelInfo[] | null> = ask().then((answer) => {
    // no answer is asked again sooner
    if (answer === null && asked?.list === list) asked = { at: now - KEPT_MS + MISSED_MS, list };
    return answer;
  });
  asked = { at: now, list };
  return list;
}

export interface ClaudeModelSources {
  /** Claude's list of models (claudeModelList) */
  offered(): Promise<readonly ClaudeModelInfo[] | null>;
  /** the model and effort the pane's transcript reports now */
  reported(): Promise<{ model: string | null; effort: string | null }>;
  /** types one line of Claude's own into the pane, or the refusal where it is not at rest at an empty prompt */
  type(text: string): Promise<Refusal | null>;
  readonly confirmMs?: number;
}

/** The model controls of the Claude Code in a terminal pane, from its sources. */
export function claudeModelControl(sources: ClaudeModelSources): ModelControl {
  const choices = async () => claudeChoices(await sources.offered() ?? []);
  return {
    read: async (): Promise<PaneModelState | null> => {
      const listed = await sources.offered();
      if (listed === null) return null;
      const offered = claudeChoices(listed);
      const now = await sources.reported();
      const levels = now.model === null ? [] : offered.get(now.model)?.levels ?? [];
      if (offered.size < 2 && levels.length === 0) return null;
      return { via: "claude", models: [...offered.values()].map(({ choice }) => choice), efforts: levels.map((level) => ({ id: level, label: level })), current: now };
    },
    change: async (change: ModelChange): Promise<void> => {
      const word = "model" in change ? (await choices()).get(change.model)?.alias : change.effort;
      if (word === undefined) throw new ModelChangeFailed("Claude Code does not offer that model now");
      const refused = await sources.type(`/${"model" in change ? "model" : "effort"} ${word}`);
      if (refused) throw new ModelChangeFailed(NOT_TYPED[refused.error.code] ?? refused.error.message);
      const deadline = Date.now() + (sources.confirmMs ?? CONFIRM_MS);
      for (;;) {
        const now = await sources.reported();
        if ("model" in change ? now.model === change.model : now.effort === change.effort) return;
        if (Date.now() >= deadline) throw new ModelChangeFailed("Claude Code did not confirm the change; check its terminal");
        await Bun.sleep(POLL_MS);
      }
    },
  };
}

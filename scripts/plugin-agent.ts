import { FAP_CONTRACT, LEGACY_CONTRACT, LEGACY_TOOL_SCHEMAS, TOOL_SCHEMAS, harnessVerb, legacyVerb, refuse, type Contract } from "../shared/harness-tool.ts";
import { homedir } from "node:os";
import { join } from "node:path";
import { mergeEnvLayers } from "../server/legacy-env.ts";
import { callAsPane, callHarness } from "../server/agent-tools/mcp.ts";
import { defaultStateDir } from "../server/update-state.ts";
import { readPluginSettings } from "./plugin-settings.ts";

const ANSWER_FLAGS = ["question_id", "choice", "choices", "text"];
/**
 * This command has no fallback to the owner's HTTP door or another run. With a launch's token (OVIS_AGENT_SOCKET and
 * OVIS_AGENT_TOKEN_FILE, even one alone) it uses that run only; with neither it asks as the hc pane it runs in, which
 * the server proves on every call while local starts are enabled (docs/harness-tool.md).
 * The fap/1 calls are `open`, `send`, `read`, `interrupt` and `close`; the ovis-harness/0 verbs (`start`, `wait`,
 * `result`, `ask`, `answer`, `stop`) still work for one release and answer as they did.
 */
export async function runAgent(words: readonly string[]): Promise<number> {
  const [word, ...rest] = words;
  const verb = word === "list" ? "ls" : word === "cancel" ? "stop" : word;
  const bad = () => { console.log(JSON.stringify(refuse("bad_request", "Invalid command. See ovis agent --help."))); return 2; };
  if (verb === undefined) return bad();
  const contract: Contract = verb === "scope" || harnessVerb(verb) ? FAP_CONTRACT : LEGACY_CONTRACT;
  const schema = verb === "scope" ? { properties: {} } : harnessVerb(verb) ? TOOL_SCHEMAS[verb] : legacyVerb(verb) ? LEGACY_TOOL_SCHEMAS[verb] : null;
  if (!schema) return bad();
  const properties: Record<string, unknown> = schema.properties;
  // fap/1 send takes an answer to the child's question as its second body
  const nested = contract === FAP_CONTRACT && verb === "send";
  const args: Record<string, unknown> = {};
  const answer: Record<string, unknown> = {};
  const positional: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (!arg) return bad();
    if (arg === "--") { positional.push(...rest.slice(i + 1)); break; }
    if (arg === "--json") continue;
    if (!arg.startsWith("--")) { positional.push(arg); continue; }
    let name = arg.slice(2).replaceAll("-", "_");
    let value: unknown;
    if (verb === "read" && ["screen","state","result","transcript"].includes(name)) { value = name; name = "what"; }
    else { value = rest[++i]; if (value === undefined) return bad(); }
    const target = nested && ANSWER_FLAGS.includes(name) ? answer : args;
    if (target === args && !Object.hasOwn(properties, name) || Object.hasOwn(target, name)) return bad();
    if (name === "choice" || name === "choices") {
      const indexes = String(value).split(",");
      if (!indexes.every(v => /^\d+$/.test(v)) || name === "choice" && indexes.length !== 1) return bad();
      target[name] = name === "choice" ? Number(value) : indexes.map(Number);
    } else if (name === "timeout_s" || name === "wait_s") target[name] = Number(value);
    else if (name === "place") {
      if (value === "parent" || value === "other") target[name] = { in: value };
      else { try { target[name] = JSON.parse(String(value)); } catch { return bad(); } }
    } else target[name] = value;
  }
  if (Object.keys(answer).length) args.answer = answer;
  for (const key of ["session","task"]) if (positional.length && Object.hasOwn(properties, key) && !(key in args)) args[key] = positional.shift();
  if (positional.length) return bad();
  const socket = process.env["OVIS_AGENT_SOCKET"], tokenFile = process.env["OVIS_AGENT_TOKEN_FILE"];
  const value = socket !== undefined || tokenFile !== undefined
    ? socket && tokenFile ? await callHarness({ socket, tokenFile }, verb, args, contract) : refuse("not_granted", "This shell has no Ovis agent run.")
    // the state folder the running Ovis uses: a settings file may set OVIS_STATE_DIR over the environment, as plugin.ts reads it
    : await callAsPane(join(defaultStateDir(mergeEnvLayers([process.env, readPluginSettings(process.env, homedir())])), "agent-tools", "hub.sock"), verb, args, process.env["HC_TERMINAL_ID"], contract);
  console.log(JSON.stringify(value));
  return value.kind === "refusal" ? 1 : 0;
}

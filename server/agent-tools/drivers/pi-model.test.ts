import { afterEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PiBridgeModelState } from "../../../shared/pi-ask-bridge.ts";
import type { PiForegroundBridge } from "../../pi.ts";
import { ModelChangeFailed } from "./driver.ts";
import { piModelControl } from "./pi-model.ts";

const roots: string[] = [];
const servers: { stop(force?: boolean): unknown }[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true);
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const STATE: PiBridgeModelState = {
  version: 2,
  pid: 840,
  models: [
    { id: "anthropic/claude-sonnet", label: "Claude Sonnet", levels: ["off", "low", "high"] },
    { id: "ollama/org/qwen:7b", label: "org/qwen:7b", levels: ["off"] },
  ],
  current: "anthropic/claude-sonnet",
  thinkingLevel: "low",
};

/** The extension's socket, answering `/v2/model` as `answer` says; every request it got is kept. */
function bridge(answer: (request: Request, body: unknown) => Response | Promise<Response>) {
  const root = mkdtempSync(join(tmpdir(), "pim-"));
  roots.push(root);
  const socket = join(root, "840.sock");
  const requests: unknown[] = [];
  servers.push(Bun.serve({
    unix: socket,
    fetch: async (request) => {
      const body = request.method === "POST" ? await request.json() : null;
      requests.push(request.method === "POST" ? body : request.method);
      return new URL(request.url).pathname === "/v2/model" ? await answer(request, body) : Response.json({ ok: false, error: "not_found" }, { status: 404 });
    },
  }));
  return { socket, requests };
}

/** The pane's foreground pi as pi.ts finds it, `foreground` saying whether it still is. */
function target(socket: string, foreground: () => boolean = () => true): () => Promise<PiForegroundBridge | null> {
  return async () => ({ pid: 840, socket, still: async () => foreground() });
}

const failure = (promise: Promise<unknown>) => promise.then(() => null, (error: unknown) => error);

describe.skipIf(process.platform === "win32")("pi model control", () => {
  it("reads pi's offered models and the levels of its current one, as pi named them", async () => {
    const { socket } = bridge(() => Response.json(STATE));

    expect(await piModelControl(target(socket)).read()).toEqual({
      via: "pi",
      models: [{ id: "anthropic/claude-sonnet", label: "Claude Sonnet" }, { id: "ollama/org/qwen:7b", label: "org/qwen:7b" }],
      efforts: [{ id: "off", label: "off" }, { id: "low", label: "low" }, { id: "high", label: "high" }],
      current: { model: "anthropic/claude-sonnet", effort: "low" },
    });
  });

  it("offers a lone model's levels, and nothing when pi offers nothing to choose", async () => {
    let state: PiBridgeModelState = { ...STATE, models: [STATE.models[0]!] };
    const { socket } = bridge(() => Response.json(state));
    expect(await piModelControl(target(socket)).read()).toMatchObject({ models: [{ id: "anthropic/claude-sonnet" }], efforts: [{ id: "off" }, { id: "low" }, { id: "high" }] });
    state = { ...STATE, models: [STATE.models[1]!], current: "ollama/org/qwen:7b", thinkingLevel: "off" };
    expect(await piModelControl(target(socket)).read()).toBeNull();
  });

  it("has no control without a bridge, with one from before the model routes, or one answering for another pi", async () => {
    expect(await piModelControl(async () => null).read()).toBeNull();
    const older = bridge(() => Response.json({ ok: false, error: "not_found" }, { status: 404 }));
    expect(await piModelControl(target(older.socket)).read()).toBeNull();
    const versionOne = bridge(() => Response.json({ ...STATE, version: 1 }));
    expect(await piModelControl(target(versionOne.socket)).read()).toBeNull();
    const other = bridge(() => Response.json({ ...STATE, pid: 841 }));
    expect(await piModelControl(target(other.socket)).read()).toBeNull();
    const huge = bridge(() => new Response(JSON.stringify({ ...STATE, padding: "x".repeat(300 * 1024) })));
    expect(await piModelControl(target(huge.socket)).read()).toBeNull();
  });

  it("drops a read once the pi that answered left the front of the pane", async () => {
    const { socket } = bridge(() => Response.json(STATE));
    expect(await piModelControl(target(socket, () => false)).read()).toBeNull();
  });

  it("sends a change with the pid it found, and returns once pi applied it", async () => {
    const { socket, requests } = bridge(() => Response.json({ version: 2, pid: 840, ok: true, state: STATE }));
    const control = piModelControl(target(socket));

    await control.change({ model: "ollama/org/qwen:7b" });
    await control.change({ effort: "high" });

    expect(requests).toEqual([{ pid: 840, model: "ollama/org/qwen:7b" }, { pid: 840, effort: "high" }]);
  });

  it("words each refusal pi gives, and never reports a refused change as applied", async () => {
    let error = "no_login";
    const { socket } = bridge(() => Response.json({ version: 2, pid: 840, ok: false, error, message: "the provider config at /home/me/.pi/agent/auth.json" }));
    const control = piModelControl(target(socket));

    expect(await failure(control.change({ model: "anthropic/claude-sonnet" })))
      .toEqual(new ModelChangeFailed("pi has no login for this model's provider: sign in with /login in its terminal"));
    for (const [code, words] of [
      ["not_offered", "pi no longer offers this model"],
      ["unknown_model", "pi does not know this model"],
      ["unsupported_effort", "pi's current model does not offer this thinking level"],
      ["something_new", "pi refused the change"],
    ]) {
      error = code!;
      expect(await failure(control.change({ effort: "max" }))).toEqual(new ModelChangeFailed(words!));
    }
  });

  it("writes nothing when the pane's pi is gone or replaced right before the change", async () => {
    const { socket, requests } = bridge(() => Response.json({ version: 2, pid: 840, ok: true, state: STATE }));

    expect(await failure(piModelControl(async () => null).change({ effort: "high" }))).toBeInstanceOf(ModelChangeFailed);
    expect(await failure(piModelControl(target(socket, () => false)).change({ effort: "high" }))).toBeInstanceOf(ModelChangeFailed);
    expect(requests).toEqual([]);
  });

  it("fails a change no pi answers for", async () => {
    const wrongPid = bridge(() => Response.json({ version: 2, pid: 841, ok: true, state: STATE }));
    expect(await failure(piModelControl(target(wrongPid.socket)).change({ effort: "high" })))
      .toEqual(new ModelChangeFailed("pi did not answer the change; check its terminal"));
    expect(await failure(piModelControl(target(join(tmpdir(), "pim-none.sock"))).change({ effort: "high" })))
      .toEqual(new ModelChangeFailed("pi did not answer the change; check its terminal"));
  });
});

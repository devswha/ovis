import { afterEach, expect } from "bun:test";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { cleanup, headers, it, launch, owner, scratch, state } from "../machine-profile.test-helpers.ts";
import { bounded } from "../relay/test-helpers.ts";
import { forkLocalRouteCases } from "./fork-machine-profile-routes.fake.ts";

afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close(); });

it("answers fork routes locally on the machine profile without herdr", async () => {
  const dir = state();
  const socket = join(realpathSync(scratch()), "herdr.sock");
  const server = launch(dir, {
    XDG_CONFIG_HOME: scratch(), HERDR_REMOTE_SOCKET: socket, HERDR_REMOTE_SESSION: "",
    OVIS_NOTES_DIR: scratch(), OVIS_SCREEN_BRIDGE: "",
  });
  await bounded(server.ready, 20_000);

  // Invalid GitHub requests are rejected before any GitHub command can run.
  for (const [method, path, status, code] of forkLocalRouteCases) {
    const response = await owner(dir, path, {
      method, headers: { ...headers, origin: "http://localhost", "content-type": "application/json" },
      ...(method === "GET" ? {} : { body: "{}" }), signal: AbortSignal.timeout(10_000),
    });
    const text = await response.text();
    const body = JSON.parse(text) as { error?: { code: string } };
    expect([method, path, response.status, body.error?.code ?? null]).toEqual([method, path, status, code]);
    for (const local of [socket, realpathSync(dir)]) {
      expect(text).not.toContain(local);
      expect([...response.headers.entries()].flat().join("\n")).not.toContain(local);
    }
  }
}, 30_000);

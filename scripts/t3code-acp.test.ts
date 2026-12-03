import { expect, test } from "bun:test";
import { chmod, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isRecord } from "../shared/harness-tool.ts";
import { T3Acp } from "./t3code-acp.ts";
import { endpoint, T3Mcp } from "./t3code-mcp.ts";

const MODE = "approval-required";
const THREAD = "t3-thread";
const RUN = "our-run";
const LINK = "https://app.t3.codes/thread/t3-thread";
type Params = Record<string, unknown>;

async function fixture(handle: (name: string, args: Params) => unknown) {
  const cwd = await realpath(import.meta.dir);
  const frames: Params[] = [];
  const launches: Params[] = [];
  const mcp = new T3Mcp({ url: endpoint("http://localhost:3773/mcp"), token: "fixture", fetch: async (_url, init) => {
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBe("Bearer fixture");
    expect(headers.get("t3-mode-limit")).toBe("approval-required/default");
    const rpc: unknown = JSON.parse(String(init.body));
    if (!isRecord(rpc)) throw new Error("expected request");
    const response = (result: unknown) => ({ jsonrpc: "2.0", id: rpc.id, result });
    if (rpc.method === "initialize") return Response.json(response({ protocolVersion: "2025-06-18" }), { headers: { "mcp-session-id": "fixture-session" } });
    expect(headers.get("mcp-session-id")).toBe("fixture-session");
    if (rpc.method === "notifications/initialized") return new Response(null, { status: 202 });
    if (rpc.method !== "tools/call" || !isRecord(rpc.params) || typeof rpc.params.name !== "string" || !isRecord(rpc.params.arguments)) {
      throw new Error("unexpected RPC");
    }
    const { name, arguments: args } = rpc.params;
    let result: unknown;
    if (name === "t3_project_read") result = { id: "project", workspaceRoot: cwd };
    else if (name === "t3_thread_launch") {
      launches.push(args);
      result = { threadId: THREAD, projectId: "project", runId: null, link: `[Thread](${LINK})` };
    } else if (name === "t3_thread_configure") result = { threadId: THREAD, runtimeMode: launches[0]?.runtimeMode };
    else result = await handle(name, args);
    return new Response(`event: message\r\ndata: ${JSON.stringify(response({ structuredContent: result }))}\r\n\r\n`, { headers: { "content-type": "text/event-stream" } });
  } });
  const bridge = new T3Acp({ projectId: "project", mcp, write: frame => frames.push(frame) });
  const rpc = (method: string, params: Params, id?: number) => bridge.receive({ jsonrpc: "2.0", method, params, ...(id === undefined ? {} : { id }) });
  await rpc("initialize", { protocolVersion: 1 }, 1);
  const start = (directory = cwd) => rpc("session/new", { cwd: directory }, 2);
  const prompt = () => rpc("session/prompt", { sessionId: THREAD, prompt: [{ type: "text", text: "our prompt" }] }, 3);
  return { frames, launches, rpc, start, prompt };
}

test("keeps a Supervised turn open during the external wait and emits only its own run's full text", async () => {
  const waiting = Promise.withResolvers<void>(), approved = Promise.withResolvers<void>();
  let waits = 0;
  const { frames, launches, start, prompt, rpc } = await fixture(async (name, args) => {
    if (name === "t3_thread_send") {
      expect(args).toMatchObject({ mode: "queue", threadId: THREAD, message: "our prompt" });
      return { runId: RUN };
    }
    if (name === "t3_thread_wait") {
      expect(args.runId).toBe(RUN);
      if (waits++ === 0) return { runId: RUN, status: "waiting", timedOut: true };
      waiting.resolve();
      await approved.promise;
      return { runId: RUN, status: "completed", timedOut: false };
    }
    if (name === "t3_thread_read") {
      if (args.afterPosition === undefined && args.itemId === undefined) return { thread: { runtimeMode: MODE, activeRunId: null }, items: [{ position: 0 }] };
      if (args.itemId === "answer") return { items: [{ itemId: "answer", sourceThreadId: THREAD, runId: RUN, text: " answer", nextTextOffset: null }] };
      return { hasMore: false, items: [
        { type: "assistant_message", sourceThreadId: THREAD, runId: "other-run", text: "wrong answer" },
        { type: "assistant_message", sourceThreadId: THREAD, runId: RUN, itemId: "answer", text: "our", nextTextOffset: 3 },
      ] };
    }
    throw new Error(`unexpected tool ${name}`);
  });
  await start();
  expect(launches).toEqual([expect.objectContaining({ runtimeMode: MODE, workspaceStrategy: { type: "root" } })]);
  expect(launches[0]).not.toHaveProperty("message");
  const pending = prompt();
  await waiting.promise;
  expect(frames.at(-1)).toMatchObject({ method: "_ovis/external_wait", params: { where: "T3 Code", url: LINK } });
  expect(frames.some(frame => frame.id === 3)).toBe(false);
  await rpc("session/cancel", { sessionId: THREAD, _meta: { ovisParent: true } });
  approved.resolve();
  await pending;
  expect(frames.slice(-3)).toEqual([
    expect.objectContaining({ method: "_ovis/external_wait_end" }),
    expect.objectContaining({ method: "session/update", params: { sessionId: THREAD, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "our answer" } } } }),
    expect.objectContaining({ id: 3, result: { stopReason: "end_turn" } }),
  ]);
});

test("does not launch a registered project at a different cwd", async () => {
  const { frames, launches, start } = await fixture(() => { throw new Error("no tools after the project lookup"); });
  await start(`${import.meta.dir}/..`);
  expect(frames.at(-1)).toMatchObject({ id: 2, error: { message: "The registered T3 project does not match this session's cwd." } });
  expect(launches).toEqual([]);
});

test("a person can cancel during the send receipt race; only the returned run is interrupted", async () => {
  const sending = Promise.withResolvers<void>(), receipt = Promise.withResolvers<void>(), interrupted = Promise.withResolvers<Params>();
  const { frames, start, prompt, rpc } = await fixture(async (name, args) => {
    if (name === "t3_thread_read") return { thread: { runtimeMode: MODE, activeRunId: null }, items: [] };
    if (name === "t3_thread_send") {
      sending.resolve();
      await receipt.promise;
      return { runId: RUN };
    }
    if (name === "t3_thread_interrupt") {
      interrupted.resolve(args);
      return { runId: RUN, status: "interrupt_requested" };
    }
    if (name === "t3_thread_wait") {
      expect(await interrupted.promise).toMatchObject({ threadId: THREAD, runId: RUN });
      return { runId: RUN, status: "interrupted", timedOut: false };
    }
    throw new Error(`unexpected tool ${name}`);
  });
  await start();
  const pending = prompt();
  await sending.promise;
  await rpc("session/cancel", { sessionId: THREAD });
  receipt.resolve();
  await pending;
  expect(frames.at(-1)).toMatchObject({ id: 3, result: { stopReason: "cancelled" } });
});

test("the stdio entry point refuses a shared bearer file and initializes with a private one without contacting T3", async () => {
  const dir = await mkdtemp(join(tmpdir(), "t3-acp-"));
  try {
    const file = join(dir, "bearer");
    await writeFile(file, "fixture-bearer\n", { mode: 0o644 });
    await chmod(file, 0o644);
    const run = () => Bun.spawn([process.execPath, join(import.meta.dir, "t3code-acp.ts")], {
      env: { OVIS_T3_MCP_URL: "https://t3.invalid/mcp", OVIS_T3_PROJECT_ID: "project", OVIS_T3_BEARER_FILE: file },
      stdin: new Blob(['{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":1}}\n']),
      stdout: "pipe", stderr: "pipe",
    });
    const denied = run();
    expect(await denied.exited).not.toBe(0);
    expect(await new Response(denied.stderr).text()).not.toContain("fixture-bearer");
    await chmod(file, 0o600);
    const allowed = run();
    const stdout = await new Response(allowed.stdout).text();
    expect(await allowed.exited).toBe(0);
    expect(JSON.parse(stdout)).toMatchObject({ id: 1, result: { protocolVersion: 1, _meta: { ovisExternalApproval: true } } });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

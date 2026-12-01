import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { speechChunks, speechText } from "../src/lib/speech.ts";
import { createServer } from "./index.ts";
import { engineEnv, handleSpeechRequest, SpeechService, type SpeechEngine } from "./speech.ts";

const streamOf = (...parts: string[]) => new ReadableStream<Uint8Array>({
  start(controller) { for (const part of parts) controller.enqueue(new TextEncoder().encode(part)); controller.close(); },
});
const post = (body: unknown) => new Request("http://ovis/api/speech", { method: "POST", body: JSON.stringify(body) });

describe("read aloud", () => {
  test("nothing loads until a reply is read, a stretch streams as it is made, the next waits for its end, and a failed load is tried again", async () => {
    const order: string[] = [];
    let loads = 0;
    const more = Promise.withResolvers<void>();
    const engine: SpeechEngine = {
      stream: async (text) => {
        order.push(`start ${text}`);
        const encoder = new TextEncoder();
        // "One." sends its first half, then holds its second until the test lets it
        return new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(encoder.encode(text.slice(0, 2)));
            if (text === "One.") await more.promise;
            controller.enqueue(encoder.encode(text.slice(2)));
            order.push(`end ${text}`);
            controller.close();
          },
        });
      },
      dispose: async () => {},
    };
    const service = new SpeechService({ stateDir: "/nonexistent", load: async () => { loads += 1; if (loads === 1) throw new Error("offline"); return engine; } });
    expect(loads).toBe(0);
    expect((await handleSpeechRequest(post({ text: "Hi.", voice: "alba" }), service)).status).toBe(500);
    const first = await handleSpeechRequest(post({ text: "One.", voice: "alba" }), service);
    expect([first.status, first.headers.get("content-type")]).toEqual([200, "audio/wav"]);
    const reader = first.body!.getReader();
    // its start arrives before the rest is made
    expect(new TextDecoder().decode((await reader.read()).value)).toBe("On");
    const second = handleSpeechRequest(post({ text: "Two.", voice: "michael" }), service);
    expect(order).toEqual(["start One."]);
    more.resolve();
    let rest = "";
    for (let part = await reader.read(); !part.done; part = await reader.read()) rest += new TextDecoder().decode(part.value);
    expect(rest).toBe("e.");
    expect(await (await second).text()).toBe("Two.");
    expect(order).toEqual(["start One.", "end One.", "start Two.", "end Two."]);
    expect(loads).toBe(2);
    for (const body of [{ text: "", voice: "alba" }, { text: "Hi.", voice: "jarvis" }, { text: "x".repeat(1001), voice: "alba" }]) {
      expect((await handleSpeechRequest(post(body), service)).status).toBe(400);
    }
  });

  test("a stretch its reader drops lets the next one start", async () => {
    const started: string[] = [];
    const engine: SpeechEngine = {
      stream: async (text) => { started.push(text); return new ReadableStream<Uint8Array>({ pull: () => new Promise(() => {}) }); },
      dispose: async () => {},
    };
    const service = new SpeechService({ stateDir: "/nonexistent", load: async () => engine });
    const first = await service.speak("One.", "alba");
    const second = service.speak("Two.", "alba");
    expect(started).toEqual(["One."]);
    await first.cancel();
    await second;
    expect(started).toEqual(["One.", "Two."]);
  });

  test("the engine's model files stay in its folder even when the server inherits another Hugging Face cache", () => {
    const env = engineEnv({ HF_HUB_CACHE: "/elsewhere/hub", HF_HOME: "/elsewhere", HF_XET_CACHE: "/elsewhere/xet", PATH: "/bin" }, "/state/pocket-tts/hf");
    expect(Object.entries(env).filter(([key]) => key !== "PATH").every(([, value]) => value?.startsWith("/state/pocket-tts/hf"))).toBe(true);
    expect(env["PATH"]).toBe("/bin");
  });

  test("stopping the server stops a running engine, which a SIGTERM would not", async () => {
    const stateDir = mkdtempSync(join(tmpdir(), "ovis-speech-stop-"));
    let disposed = 0;
    const engine: SpeechEngine = { stream: async () => streamOf("RIFF"), dispose: async () => { disposed += 1; } };
    const speech = new SpeechService({ stateDir, load: async () => engine });
    const server = createServer({ port: 0, hostname: "127.0.0.1", stateDir, token: "t", machines: false, sidecar: false, tailscaleOwner: null, speech });
    try {
      await (await speech.speak("Hi.", "alba")).cancel();
      expect(disposed).toBe(0);
    } finally { await server.stop(); rmSync(stateDir, { recursive: true, force: true }); }
    expect(disposed).toBe(1);
  });

  test("a server that used Kokoro removes its install once, and leaves the new engine's files alone", async () => {
    const stateDir = mkdtempSync(join(tmpdir(), "ovis-speech-"));
    try {
      mkdirSync(join(stateDir, "speech/node_modules/kokoro-js"), { recursive: true });
      writeFileSync(join(stateDir, "speech/package.json"), JSON.stringify({ dependencies: { "kokoro-js": "1.2.1" } }));
      mkdirSync(join(stateDir, "pocket-tts/hf"), { recursive: true });
      await new SpeechService({ stateDir }).cleanup;
      expect(existsSync(join(stateDir, "speech"))).toBe(false);
      expect(existsSync(join(stateDir, "pocket-tts/hf"))).toBe(true);
      await new SpeechService({ stateDir }).cleanup;
    } finally { rmSync(stateDir, { recursive: true, force: true }); }
  });

  test("a reply is read without its code, tables and addresses, the first stretch one sentence", () => {
    const text = speechText("## Done\n\nI fixed **the bug** in `auth.ts`. See [the PR](https://x.y/1).\n\n```ts\nconst a = 1;\n```\n\n| a | b |\n|---|---|\n\n- Tests pass. Ship it?");
    expect(text).toBe("Done\n\nI fixed the bug in auth.ts. See the PR.\n\nTests pass. Ship it?");
    expect(speechChunks(text)).toEqual(["Done", "I fixed the bug in auth.ts. See the PR. Tests pass. Ship it?"]);
  });
});

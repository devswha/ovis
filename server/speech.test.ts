import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { speechChunks, speechText } from "../src/lib/speech.ts";
import { createServer } from "./index.ts";
import { engineEnv, handleSpeechRequest, sizedWav, SpeechService, type SpeechEngine } from "./speech.ts";

const post = (body: unknown) => new Request("http://ovis/api/speech", { method: "POST", body: JSON.stringify(body) });

describe("read aloud", () => {
  test("nothing loads until a reply is read, requests take turns, and a failed load is tried again", async () => {
    const order: string[] = [];
    let loads = 0;
    const started = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const engine: SpeechEngine = {
      wav: async (text) => {
        order.push(`start ${text}`);
        if (text === "One.") { started.resolve(); await finish.promise; }
        order.push(`end ${text}`);
        return new TextEncoder().encode(text).buffer;
      },
      dispose: async () => {},
    };
    const service = new SpeechService({ stateDir: "/nonexistent", load: async () => { loads += 1; if (loads === 1) throw new Error("offline"); return engine; } });
    expect(loads).toBe(0);
    expect((await handleSpeechRequest(post({ text: "Hi.", voice: "alba" }), service)).status).toBe(500);
    const first = handleSpeechRequest(post({ text: "One.", voice: "alba" }), service);
    await started.promise;
    const second = handleSpeechRequest(post({ text: "Two.", voice: "michael" }), service);
    finish.resolve();
    const [a, b] = await Promise.all([first, second]);
    expect([a.status, b.status, a.headers.get("content-type")]).toEqual([200, 200, "audio/wav"]);
    expect(await a.text()).toBe("One.");
    expect(order).toEqual(["start One.", "end One.", "start Two.", "end Two."]);
    expect(loads).toBe(2);
    for (const body of [{ text: "", voice: "alba" }, { text: "Hi.", voice: "jarvis" }, { text: "x".repeat(1001), voice: "alba" }]) {
      expect((await handleSpeechRequest(post(body), service)).status).toBe(400);
    }
  });

  test("the engine's streamed WAV, sized 2 GB in its header, gets its real sizes", () => {
    const wav = new ArrayBuffer(44 + 100);
    const view = new DataView(wav);
    view.setUint32(4, 2_000_000_036, true);
    view.setUint32(40, 2_000_000_000, true);
    sizedWav(wav);
    expect([view.getUint32(4, true), view.getUint32(40, true)]).toEqual([136, 100]);
    expect(() => sizedWav(new ArrayBuffer(10))).toThrow("no audio");
  });

  test("the engine's model files stay in its folder even when the server inherits another Hugging Face cache", () => {
    const env = engineEnv({ HF_HUB_CACHE: "/elsewhere/hub", HF_HOME: "/elsewhere", HF_XET_CACHE: "/elsewhere/xet", PATH: "/bin" }, "/state/pocket-tts/hf");
    expect(Object.entries(env).filter(([key]) => key !== "PATH").every(([, value]) => value?.startsWith("/state/pocket-tts/hf"))).toBe(true);
    expect(env["PATH"]).toBe("/bin");
  });

  test("stopping the server stops a running engine, which a SIGTERM would not", async () => {
    const stateDir = mkdtempSync(join(tmpdir(), "ovis-speech-stop-"));
    let disposed = 0;
    const engine: SpeechEngine = { wav: async () => new ArrayBuffer(44), dispose: async () => { disposed += 1; } };
    const speech = new SpeechService({ stateDir, load: async () => engine });
    const server = createServer({ port: 0, hostname: "127.0.0.1", stateDir, token: "t", machines: false, sidecar: false, tailscaleOwner: null, speech });
    try {
      await speech.speak("Hi.", "alba");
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

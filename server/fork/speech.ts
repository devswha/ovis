/**
 * Read aloud (shared/speech.ts): Kyutai's Pocket TTS turns a stretch of an agent's reply into WAV on this machine,
 * free and offline. Nothing is downloaded or started until the first request: the engine is one standalone binary
 * (no Python) that goes into the state directory then, with its model weights beside it (HF_HOME points there, so
 * removing the folder removes everything). It runs as `pocket-tts serve` on a loopback port while read aloud is in
 * use, so the model loads once, and is stopped after a quiet spell; requests take turns, sparing a small machine's CPU.
 * Its audio is passed on as the engine makes it, so a browser plays a stretch's start while its end is being made.
 */

import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { SPEECH_MAX_CHARS, SPEECH_VOICES, type SpeechVoice } from "../../shared/speech.ts";
import { errorResponse, isJsonObject, jsonResponse, setRequestRoute } from "../http.ts";

const RELEASE = "v4.0.1";
const VERSION = "3.3.0";
const LANGUAGE = "english_drifting_26-09";
const IDLE_MS = 10 * 60_000;
// the first start downloads the model weights (about 200 MB) before it listens
const START_TIMEOUT_MS = 10 * 60_000;

/** Release archives by `platform-arch`, with the sha256 each must have (x86 builds need AVX2). */
const ARCHIVES: Record<string, { triple: string; ext: string; sha256: string }> = {
  "linux-x64": { triple: "x86_64-unknown-linux-gnu", ext: "tar.gz", sha256: "9abff0aa138a804e44052952d8c3bdaae247fb267ca8f4b83fe178897d1a0559" },
  "linux-arm64": { triple: "aarch64-unknown-linux-gnu", ext: "tar.gz", sha256: "2b9a727bffd86ea6d73370d675cbd91a7db118f11b7f5a60343c2d5da12b187a" },
  "darwin-x64": { triple: "x86_64-apple-darwin", ext: "tar.gz", sha256: "f04baa94d4fc47a689cc9f11ca2b0ba869dc002f9e78e15d387c6ecaeb1d654b" },
  "darwin-arm64": { triple: "aarch64-apple-darwin", ext: "tar.gz", sha256: "ee9ca6c7c000ee72c5846e3a8ba01d08f56636d94a614d2259c3f12b8fd69afa" },
  "win32-x64": { triple: "x86_64-pc-windows-msvc", ext: "zip", sha256: "98753041f2e65744b989776f87bccb93f1f574a08afe1890c5427ec94cd6309c" },
};

/** What reading aloud needs from the engine; tests pass their own. */
export interface SpeechEngine {
  /** A stretch as WAV, streamed as it is made: its header comes first, with placeholder sizes the browser does not read. */
  stream(text: string, voice: SpeechVoice, signal?: AbortSignal): Promise<ReadableStream<Uint8Array>>;
  dispose(): Promise<void>;
}

/** Downloads the pinned release into `<dir>/<release name>` once, checking its sha256, and returns the binary's path. */
async function installBinary(dir: string): Promise<string> {
  const archive = ARCHIVES[`${process.platform}-${process.arch}`];
  if (!archive) throw new Error(`read aloud has no Pocket TTS build for ${process.platform} ${process.arch}`);
  const name = `pocket-tts-${VERSION}-${archive.triple}`;
  const binary = join(dir, name, name, process.platform === "win32" ? "pocket-tts.exe" : "pocket-tts");
  if (existsSync(binary)) return binary;
  const response = await fetch(`https://github.com/kyutai-labs/pocket-tts/releases/download/${RELEASE}/${name}.${archive.ext}`);
  if (!response.ok) throw new Error(`downloading Pocket TTS failed: HTTP ${response.status}`);
  const bytes = await response.arrayBuffer();
  const sha256 = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
  if (sha256 !== archive.sha256) throw new Error(`Pocket TTS download does not match its pinned sha256 (got ${sha256})`);
  // unpacked beside the final folder and renamed into place, so a half-unpacked install is never mistaken for a whole one
  const partial = join(dir, `${name}.partial`);
  rmSync(partial, { recursive: true, force: true });
  mkdirSync(partial, { recursive: true });
  const file = join(partial, `archive.${archive.ext}`);
  writeFileSync(file, new Uint8Array(bytes));
  const unpack = Bun.spawn(["tar", "-xf", file, "-C", partial], { stdout: "ignore", stderr: "pipe" });
  if (await unpack.exited !== 0) throw new Error(`unpacking Pocket TTS failed: ${(await new Response(unpack.stderr).text()).trim().slice(-300)}`);
  rmSync(file);
  renameSync(partial, join(dir, name));
  return binary;
}

/** A port nothing listens on right now. */
function freePort(): number {
  const probe = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response() });
  const { port } = probe;
  void probe.stop(true);
  return port!;
}

/** The engine's environment: every Hugging Face cache lands under `home`, whatever the server inherited, so removing the folder removes it all. */
export function engineEnv(inherited: NodeJS.ProcessEnv, home: string): NodeJS.ProcessEnv {
  const hub = join(home, "hub");
  return { ...inherited, HF_HOME: home, HF_HUB_CACHE: hub, HUGGINGFACE_HUB_CACHE: hub, HF_XET_CACHE: join(home, "xet"), HF_ASSETS_CACHE: join(home, "assets") };
}

/** Runs `pocket-tts serve` and returns the child with a getter for the tail of its log (an unread stderr pipe would stall it). */
function spawnServe(binary: string, port: number, home: string) {
  const child = Bun.spawn([binary, "serve", "--host", "127.0.0.1", "--port", String(port), "--language", LANGUAGE], {
    stdout: "ignore", stderr: "pipe", env: engineEnv(process.env, home),
  });
  let log = "";
  void (async () => { for await (const chunk of child.stderr) log = (log + new TextDecoder().decode(chunk)).slice(-300); })().catch(() => {});
  return { child, log: () => log.trim() };
}

/** Installs Pocket TTS under `dir` on first use, starts `pocket-tts serve` and waits until it answers. */
async function startPocket(dir: string): Promise<SpeechEngine> {
  const binary = await installBinary(dir);
  const port = freePort();
  const base = `http://127.0.0.1:${port}`;
  const { child, log } = spawnServe(binary, port, join(dir, "hf"));
  // an orphaned engine would hold its port and memory after this server dies
  const killOnExit = () => child.kill();
  process.once("exit", killOnExit);
  const stop = async () => { process.off("exit", killOnExit); child.kill(); await child.exited; };
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (!await fetch(`${base}/`).then((response) => response.ok, () => false)) {
    const failure = child.exitCode !== null ? `stopped while starting: ${log()}` : Date.now() > deadline ? "did not start in time" : null;
    if (failure) { await stop(); throw new Error(`Pocket TTS ${failure}`); }
    await Bun.sleep(500);
  }
  return {
    stream: async (text, voice, signal) => {
      const form = new FormData();
      form.set("text", text);
      form.set("voice_url", voice);
      const response = await fetch(`${base}/tts`, { method: "POST", body: form, signal });
      if (!response.ok || !response.body) throw new Error(`Pocket TTS answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
      return response.body;
    },
    dispose: stop,
  };
}

export interface SpeechServiceOptions {
  stateDir: string;
  load?: () => Promise<SpeechEngine>;
  /** how long a quiet spell lasts before the engine stops (10 minutes) */
  idleMs?: number;
}

export class SpeechService {
  private readonly load: () => Promise<SpeechEngine>;
  private readonly idleMs: number;
  private engine: Promise<SpeechEngine> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private idle: ReturnType<typeof setTimeout> | null = null;
  /** Read aloud used to be Kokoro, installed in `<stateDir>/speech` (hundreds of MB); a server that has it removes it, once. */
  readonly cleanup: Promise<void>;

  constructor(options: SpeechServiceOptions) {
    this.idleMs = options.idleMs ?? IDLE_MS;
    this.load = options.load ?? (() => startPocket(join(options.stateDir, "pocket-tts")));
    this.cleanup = rm(join(options.stateDir, "speech"), { recursive: true, force: true }).catch(() => {});
  }

  /**
   * One stretch at a time: a second phone, or the next stretch, waits until the stream being made has ended, been
   * read to its end or been dropped by its reader.
   */
  speak(text: string, voice: SpeechVoice, signal?: AbortSignal): Promise<ReadableStream<Uint8Array>> {
    const { promise: ended, resolve: end } = Promise.withResolvers<void>();
    const turn = this.queue.then(async () => {
      signal?.throwIfAborted();
      if (this.idle) clearTimeout(this.idle);
      // a failed load is forgotten, so the next tap tries again
      const engine = this.engine ??= this.load().catch((error: unknown) => { this.engine = null; throw error; });
      // an engine that failed (a stopped child) is dropped, so the next tap starts a fresh one
      const failed = (error: unknown): never => { void this.unload(); throw error; };
      const reader = await (await engine).stream(text, voice, signal).catch(failed).then((body) => body.getReader());
      return new ReadableStream<Uint8Array>({
        pull: async (controller) => {
          try {
            const { done, value } = await reader.read();
            if (done) { controller.close(); end(); } else controller.enqueue(value);
          } catch (error) { controller.error(error); end(); void this.unload(); }
        },
        cancel: async (reason) => { end(); await reader.cancel(reason).catch(() => {}); },
      });
    });
    turn.catch(() => end());
    this.queue = ended.then(() => { this.idle = setTimeout(() => void this.unload(), this.idleMs); this.idle.unref?.(); });
    return turn;
  }

  /** Stops the engine now, as the server shuts down: a child outlives its parent's SIGTERM. */
  stop(): Promise<void> {
    if (this.idle) clearTimeout(this.idle);
    return this.unload();
  }

  private async unload(): Promise<void> {
    const engine = this.engine;
    this.engine = null;
    await (await engine?.catch(() => null))?.dispose();
  }
}

export async function handleSpeechRequest(request: Request, service: SpeechService): Promise<Response> {
  setRequestRoute("/api/speech");
  if (request.method !== "POST") return jsonResponse({ error: { code: "method_not_allowed", message: "Use POST /api/speech" } }, 405, { allow: "POST" });
  let body: unknown;
  try { body = await request.json(); } catch { body = null; }
  const text = isJsonObject(body) && typeof body["text"] === "string" ? body["text"].trim() : "";
  const voice = isJsonObject(body) ? body["voice"] : undefined;
  if (!text || text.length > SPEECH_MAX_CHARS || !SPEECH_VOICES.includes(voice as SpeechVoice)) {
    return jsonResponse({ error: { code: "invalid_request", message: `Send { text, voice }: text of 1-${SPEECH_MAX_CHARS} characters and a known voice` } }, 400);
  }
  try {
    const audio = await service.speak(text, voice as SpeechVoice, request.signal);
    return new Response(audio, { status: 200, headers: { "content-type": "audio/wav", "cache-control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * Read aloud: one agent reply at a time is spoken by the server's Pocket TTS (shared/speech.ts). The reply loses what
 * a voice should not read (code, tables, links' addresses, markdown marks) and is cut into stretches that grow from
 * one sentence. Each stretch plays as its audio streams in, a piece at a time, so speech starts as the engine's first
 * words are made. The server makes a few stretches ahead while earlier ones play, and each piece is scheduled to start
 * the sample the one before ends, so speech runs without breaks. Pausing freezes the audio clock, and the last few
 * replies keep their audio, so resuming or reading one again makes nothing twice.
 */
import { useSyncExternalStore } from "react";
import { SPEECH_MAX_CHARS, type SpeechVoice } from "../../../shared/speech.ts";

/** The words a listener should hear: code blocks, tables, images and addresses go, link text and prose stay. */
export function speechText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?(?:```|$)/g, "\n")
    .replace(/^[ \t]*\|.*\|[ \t]*$/gm, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/(\*\*|__|~~|\*|_)(\S(?:.*?\S)?)\1/g, "$2")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/^[ \t]{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/gm, "")
    .replace(/^[ \t]*[-*_]{3,}[ \t]*$/gm, "")
    .split(/\n{2,}/)
    .map((block) => block.replace(/\s+/g, " ").trim())
    .filter((block) => /[\p{L}\p{N}]/u.test(block))
    .join("\n\n");
}

/** Stretches the server makes ahead of the one playing. It makes them one at a time, so more only wait in line. */
const AHEAD = 3;
/** The shortest stretch after the first, so a reply opening with "Sure." does not crawl along in tiny requests. */
const MIN_CHARS = 60;

/**
 * Stretches of whole sentences: the first is one sentence, so speech starts soon. Each one after may be at most
 * twice as long as the one before, up to `size` characters: the server speaks about twice as fast as it plays, so
 * the next is made before the last one ends. A sentence longer than a request is cut at a space.
 */
export function speechChunks(text: string, size = 300): string[] {
  const sentences = text.split(/\n{2,}/).flatMap((block) => block.match(/.+?(?:[.!?]+["')\]]*(?=\s|$)|$)\s*/g) ?? [])
    .map((sentence) => sentence.trim()).filter(Boolean)
    .flatMap((sentence) => {
      const parts: string[] = [];
      let rest = sentence;
      while (rest.length > SPEECH_MAX_CHARS) {
        const cut = rest.lastIndexOf(" ", SPEECH_MAX_CHARS);
        const at = cut > 0 ? cut : SPEECH_MAX_CHARS;
        parts.push(rest.slice(0, at));
        rest = rest.slice(at).trim();
      }
      return [...parts, rest];
    });
  const chunks: string[] = [];
  let limit = 0;
  for (const sentence of sentences) {
    const last = chunks.length > 1 ? chunks[chunks.length - 1]! : null;
    if (last !== null && last.length + sentence.length + 1 <= limit) {
      chunks[chunks.length - 1] = `${last} ${sentence}`;
      continue;
    }
    if (chunks.length > 0) limit = Math.min(size, Math.max(MIN_CHARS, 2 * chunks[chunks.length - 1]!.length));
    chunks.push(sentence);
  }
  return chunks;
}

export type SpeechStatus = "idle" | "loading" | "playing" | "paused" | "failed";
interface Playback { id: string; status: SpeechStatus }

/** Pocket TTS's sample rate: the audio clock runs at it, so pieces join sample for sample, none resampled at a join. */
const ENGINE_RATE = 24_000;
/** The least audio a piece holds, but a stretch's last: the engine streams 80 ms frames, a node each would be needless. */
const PIECE_SECONDS = 0.1;

/** A stretch's audio as it streams in: its pieces so far, then whether it all came. One reader at a time. */
class Arriving {
  readonly pieces: AudioBuffer[] = [];
  state: "coming" | "whole" | "failed" = "coming";
  private wake: (() => void) | null = null;
  add(piece: AudioBuffer): void { this.pieces.push(piece); this.poke(); }
  finish(state: "whole" | "failed"): void { this.state = state; this.poke(); }
  private poke(): void { const wake = this.wake; this.wake = null; wake?.(); }
  /** Each piece once it has come; a stretch that failed throws where its audio stopped. */
  async *read(): AsyncGenerator<AudioBuffer> {
    for (let index = 0; ;) {
      if (index < this.pieces.length) yield this.pieces[index++]!;
      else if (this.state === "whole") return;
      else if (this.state === "failed") throw new Error("speech stretch failed");
      else await new Promise<void>((resolve) => { this.wake = resolve; });
    }
  }
}

/** Replies whose audio is kept, newest last; a long one is a few MB. */
const KEPT = 4;
const kept = new Map<string, { text: string; takes: Arriving[] }>();

function keptAudio(id: string, voice: SpeechVoice, text: string): Arriving[] {
  const key = `${voice}:${id}`;
  let entry = kept.get(key);
  if (entry?.text !== text) entry = { text, takes: [] };
  kept.delete(key);
  kept.set(key, entry);
  for (const old of kept.keys()) {
    if (kept.size <= KEPT) break;
    kept.delete(old);
  }
  return entry.takes;
}

let playback: Playback = { id: "", status: "idle" };
/** The agent (its sidebar key) whose reply is or was last read by itself; "" for a tapped one or after a Stop. */
let owner = "";
/** Replies of agents that speak their replies (voice/speakReplies.ts) that ended while another was read. */
let queue: { owner: string; id: string; markdown: string; voice: SpeechVoice; intro?: Intro }[] = [];
/** Who speaks, said before a reply when the listener cannot see it; null when they can. Asked as the reply starts. */
export type Intro = () => string | null;
let session = 0;
let context: AudioContext | null = null;
const sources = new Set<AudioBufferSourceNode>();
let abort: AbortController | null = null;
const listeners = new Set<() => void>();

function set(next: Playback): void {
  playback = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void): (() => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** Where `id` stands: only the reply being read is ever loading, playing or paused. */
export function useSpeechStatus(id: string): SpeechStatus {
  return useSyncExternalStore(subscribe, () => (playback.id === id ? playback.status : "idle"), () => "idle");
}

/**
 * Whether agent `key` (its sidebar key) is heard now: a reply it reads by itself plays, not loading, paused or failed.
 * A tapped reply has no agent: its id names a pane but not its PC.
 */
export function useSpeaking(key: string): boolean {
  return useSyncExternalStore(subscribe, () => key !== "" && owner === key && playback.status === "playing", () => false);
}

/** A running context holds the phone's audio output (and a wakelock) open, so it is let go while nothing is read. `speak` resumes it from the tap. */
function rest(): void {
  void context?.suspend().catch(() => undefined);
}

/** Whether a reply is being read now: loading, playing or paused. */
export const speechBusy = (): boolean => playback.status === "loading" || playback.status === "playing" || playback.status === "paused";

export function stopSpeech(): void {
  queue = [];
  // after a Stop the next reply says again who speaks
  owner = "";
  halt();
  rest();
}

/** Reads the next queued reply, or lets the audio rest when none waits. */
function next(): void {
  const item = queue.shift();
  // the reply just before was the same agent's: the listener knows who goes on
  if (item) play(item.id, introduced(item.owner === owner ? undefined : item.intro, item.markdown), item.voice, item.owner);
  else rest();
}

const introduced = (intro: Intro | undefined, markdown: string): string => {
  const words = intro?.() ?? null;
  return words === null ? markdown : `${words}\n\n${markdown}`;
};

/**
 * Reads reply `id` of agent `from` when the reply being read ends, at once when none is. Nothing taps for it, so a
 * browser that keeps audio for a gesture may refuse it: it then shows as failed, quietly, and the next one is tried.
 */
export function queueSpeech(from: string, id: string, markdown: string, voice: SpeechVoice, intro?: Intro): void {
  if ((playback.id === id && playback.status !== "failed") || queue.some((item) => item.id === id)) return;
  if (playback.status === "idle" || playback.status === "failed") play(id, introduced(from === owner ? undefined : intro, markdown), voice, from);
  else queue.push({ owner: from, id, markdown, voice, ...(intro ? { intro } : {}) });
}

/** Stops the reply agent `from` is speaking and drops its queued ones: it works again, or speaks no more. */
export function dropSpeech(from: string): void {
  queue = queue.filter((item) => item.owner !== from);
  if (owner !== from || playback.status === "idle") return;
  halt();
  next();
}

/** Drops the replies of every agent `keep` turns away: it speaks no more. A tapped reply stays. */
export function dropSpeechUnless(keep: (from: string) => boolean): void {
  for (const from of new Set([owner, ...queue.map((item) => item.owner)])) if (from !== "" && !keep(from)) dropSpeech(from);
}

/** The one audio context, made at the engine's rate where the browser allows it. */
function audio(): AudioContext {
  if (context) return context;
  try { context = new AudioContext({ sampleRate: ENGINE_RATE }); } catch { context = new AudioContext(); }
  return context;
}

/** Lets later replies play with no tap where the browser allows it: call it from the tap that turns them on. */
export function unlockSpeech(): void {
  if (typeof AudioContext === "undefined") return;
  void audio().resume().then(() => { if (playback.status === "idle") rest(); }, () => undefined);
}

function halt(): void {
  session += 1;
  abort?.abort();
  abort = null;
  for (const node of sources) {
    try { node.stop(); } catch { /* it had not started */ }
  }
  sources.clear();
  if (playback.status !== "idle") set({ id: "", status: "idle" });
}

/** Pauses or resumes the reply being read. Call it from the tap itself, as iOS resumes audio only on a gesture. */
export function toggleSpeechPause(): void {
  if (!context || (playback.status !== "playing" && playback.status !== "paused")) return;
  const pausing = playback.status === "playing";
  void (pausing ? context.suspend() : context.resume());
  set({ id: playback.id, status: pausing ? "paused" : "playing" });
}

/** A WAV's sample format and where its samples start, once its header has come; null while more is needed. */
export function wavFormat(bytes: Uint8Array): { rate: number; channels: number; start: number } | null {
  if (bytes.length < 12) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number): string => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("speech is not WAV");
  let format: { rate: number; channels: number } | null = null;
  for (let at = 12; at + 8 <= bytes.length;) {
    const id = tag(at), size = view.getUint32(at + 4, true);
    // a streamed WAV's data size is a placeholder: its samples run to the end of the stream
    if (id === "data") {
      if (format === null) throw new Error("speech WAV has no format before its samples");
      return { ...format, start: at + 8 };
    }
    if (at + 8 + size > bytes.length) return null;
    if (id === "fmt ") {
      if (view.getUint16(at + 8, true) !== 1 || view.getUint16(at + 22, true) !== 16) throw new Error("speech is not 16-bit PCM");
      format = { channels: view.getUint16(at + 10, true), rate: view.getUint32(at + 12, true) };
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

/** 16-bit PCM samples as an AudioBuffer. */
function pieceOf(bytes: Uint8Array, rate: number, channels: number): AudioBuffer {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const frames = bytes.byteLength / (2 * channels);
  const buffer = audio().createBuffer(channels, frames, rate);
  for (let channel = 0; channel < channels; channel++) {
    const data = buffer.getChannelData(channel);
    for (let frame = 0; frame < frames; frame++) data[frame] = view.getInt16((frame * channels + channel) * 2, true) / 32768;
  }
  return buffer;
}

/** Streams stretch `text` into `take`, a piece each time a tenth of a second or more of audio has come. */
async function streamChunk(text: string, voice: SpeechVoice, signal: AbortSignal, take: Arriving): Promise<void> {
  try {
    const response = await fetch("/api/speech", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, voice }), credentials: "same-origin", signal });
    if (!response.ok || !response.body) throw new Error(`speech ${response.status}`);
    const reader = response.body.getReader();
    let held = new Uint8Array(0);
    let format: ReturnType<typeof wavFormat> = null;
    for (;;) {
      const { done, value } = await reader.read();
      if (value) { const joined = new Uint8Array(held.length + value.length); joined.set(held); joined.set(value, held.length); held = joined; }
      if (format === null) {
        format = wavFormat(held);
        if (format === null) { if (done) throw new Error("speech ended before its samples"); continue; }
        held = held.subarray(format.start);
      }
      const frame = 2 * format.channels;
      const whole = held.length - (held.length % frame);
      if (whole > 0 && (done || whole >= PIECE_SECONDS * format.rate * frame)) {
        take.add(pieceOf(held.subarray(0, whole), format.rate, format.channels));
        held = held.slice(whole);
      }
      if (done) break;
    }
    take.finish("whole");
  } catch {
    take.finish("failed");
  }
}

/** Starts `buffer` at `at` on the audio clock; the promise settles when it has played. */
function schedule(buffer: AudioBuffer, at: number): Promise<void> {
  return new Promise((resolve) => {
    const node = context!.createBufferSource();
    node.buffer = buffer;
    node.connect(context!.destination);
    node.onended = () => { sources.delete(node); resolve(); };
    sources.add(node);
    node.start(at);
  });
}

/**
 * Reads `markdown` aloud as reply `id`, stopping whatever was being read. Call it from the tap itself: iOS lets
 * only a user gesture start audio, so the AudioContext is made and resumed before anything is awaited.
 */
export function speak(id: string, markdown: string, voice: SpeechVoice): void {
  queue = [];
  play(id, markdown, voice, "");
}

function play(id: string, markdown: string, voice: SpeechVoice, from: string): void {
  halt();
  owner = from;
  const text = speechText(markdown);
  const chunks = speechChunks(text);
  if (chunks.length === 0 || typeof AudioContext === "undefined") { if (from !== "") next(); return; }
  const takes = keptAudio(id, voice, text);
  const context = audio();
  void context.resume().catch(() => undefined);
  const mine = ++session;
  const controller = abort = new AbortController();
  set({ id, status: "loading" });
  void (async () => {
    // a stretch whose audio all came is played again as kept; one a stop cut short is asked for again
    const ask = (index: number) => {
      if (index >= chunks.length || takes[index]?.state === "whole") return;
      void streamChunk(chunks[index]!, voice, controller.signal, takes[index] = new Arriving());
    };
    try {
      for (let index = 0; index <= AHEAD; index++) ask(index);
      // the audio clock in whole samples, so each piece starts the sample the one before ends
      const rate = context.sampleRate;
      let end = 0;
      let played: Promise<void> = Promise.resolve();
      for (let index = 0; index < chunks.length; index++) {
        for await (const piece of takes[index]!.read()) {
          if (mine !== session) return;
          // a reply nobody tapped for, where the browser kept the audio asleep: it would wait silent forever (once it
          // plays, a sleeping context is the user's pause)
          if (from !== "" && playback.status === "loading" && context.state !== "running") throw new Error("audio needs a tap");
          const at = Math.max(Math.ceil(context.currentTime * rate), end);
          end = at + Math.round(piece.duration * rate);
          played = schedule(piece, at / rate);
          if (playback.status === "loading") set({ id, status: "playing" });
        }
        if (mine !== session) return;
        ask(index + AHEAD + 1);
      }
      await played;
      if (mine === session) { set({ id: "", status: "idle" }); next(); }
    } catch {
      if (mine === session) { set({ id, status: "failed" }); next(); }
    }
  })();
}

import { afterAll, beforeAll, beforeEach, expect, it } from "bun:test";
import { dropSpeech, queueSpeech, speak, speechChunks, stopSpeech, toggleSpeechPause } from "./speech.ts";
import { fakeBuffer, silentWav } from "./speech.fixture.ts";

type Source = { onended: (() => void) | null; connect(): void; start(): void; stop(): void };
let sources: Source[] = [];
class FakeAudioContext {
  state = "running";
  currentTime = 0;
  destination = {};
  async resume() { this.state = "running"; }
  async suspend() { this.state = "suspended"; }
  sampleRate = 24_000;
  createBuffer(channels: number, frames: number, rate: number) { return fakeBuffer(channels, frames, rate); }
  createBufferSource(): Source {
    const source: Source = { onended: null, connect() {}, start() {}, stop() {} };
    sources.push(source);
    return source;
  }
}

/** The texts the server was asked to speak, in order: a reply starts with its first stretch's request. */
let asked: string[] = [];
/** A request for one of these texts waits until the test lets it answer. */
let held = new Map<string, () => void>();
/** A request for one of these texts answers with this stream instead of a whole second of silence. */
let streamed = new Map<string, ReadableStream<Uint8Array>>();
const realFetch = globalThis.fetch;
const realContext = (globalThis as { AudioContext?: unknown }).AudioContext;
beforeAll(() => {
  Object.assign(globalThis, { AudioContext: FakeAudioContext });
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    const { text } = JSON.parse(String(init?.body)) as { text: string };
    asked.push(text);
    if (held.has(text)) await new Promise<void>((resolve) => held.set(text, resolve));
    return new Response(streamed.get(text) ?? silentWav());
  }) as typeof fetch;
});
afterAll(() => {
  stopSpeech();
  globalThis.fetch = realFetch;
  Object.assign(globalThis, { AudioContext: realContext });
});
beforeEach(() => {
  stopSpeech();
  asked = [];
  sources = [];
  held = new Map();
  streamed = new Map();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
/** The reply being read plays to its end. */
async function ends(): Promise<void> {
  await settle();
  sources.at(-1)!.onended?.();
  await settle();
}

it("reads queued replies one at a time, in the order they ended", async () => {
  queueSpeech("pc:a", "a:1", "First reply.", "alba");
  queueSpeech("pc:b", "b:1", "Second reply.", "alba");
  queueSpeech("pc:a", "a:2", "Third reply.", "alba");
  await settle();
  expect(asked).toEqual(["First reply."]);
  await ends();
  expect(asked).toEqual(["First reply.", "Second reply."]);
  await ends();
  expect(asked).toEqual(["First reply.", "Second reply.", "Third reply."]);
});

it("queues a reply once, however often it is asked for", async () => {
  queueSpeech("pc:a", "a:once", "Only once.", "alba");
  queueSpeech("pc:b", "b:wait", "Waiting.", "alba");
  queueSpeech("pc:b", "b:wait", "Waiting.", "alba");
  await ends();
  await ends();
  expect(asked).toEqual(["Only once.", "Waiting."]);
  await ends();
  expect(asked).toEqual(["Only once.", "Waiting."]);
});

it("drops the queue when a speaker button is tapped, and reads only the tapped reply", async () => {
  queueSpeech("pc:a", "a:3", "Queued one.", "alba");
  queueSpeech("pc:b", "b:3", "Queued two.", "alba");
  speak("c:1", "Tapped reply.", "alba");
  await ends();
  expect(asked).toEqual(["Queued one.", "Tapped reply."]);
  await ends();
  expect(asked).toEqual(["Queued one.", "Tapped reply."]);
});

it("drops the queue on Stop", async () => {
  queueSpeech("pc:a", "a:4", "Before stop.", "alba");
  queueSpeech("pc:b", "b:4", "Never read.", "alba");
  await settle();
  stopSpeech();
  await ends();
  expect(asked).toEqual(["Before stop."]);
});

it("stops an agent's reply and drops its queued ones when it works again, and reads the next agent's", async () => {
  queueSpeech("pc:a", "a:5", "Agent a speaks.", "alba");
  queueSpeech("pc:a", "a:6", "Agent a again.", "alba");
  queueSpeech("pc:b", "b:5", "Agent b speaks.", "alba");
  await settle();
  dropSpeech("pc:a");
  await settle();
  expect(asked).toEqual(["Agent a speaks.", "Agent b speaks."]);
  await ends();
  expect(asked).toEqual(["Agent a speaks.", "Agent b speaks."]);
});

it("drops only the queued replies of an agent that is not being read", async () => {
  queueSpeech("pc:b", "b:7", "Agent b first.", "alba");
  queueSpeech("pc:a", "a:7", "Agent a dropped.", "alba");
  queueSpeech("pc:c", "c:7", "Agent c after.", "alba");
  dropSpeech("pc:a");
  await ends();
  expect(asked).toEqual(["Agent b first.", "Agent c after."]);
});

it("keeps a reply paused while its later words arrive, the next one waiting", async () => {
  const reply = "Opening words of a long reply. Then its second sentence. And its third one.";
  const [, second] = speechChunks(reply);
  held.set(second!, () => {});
  queueSpeech("pc:a", "a:9", reply, "alba");
  queueSpeech("pc:b", "b:9", "Next reply.", "alba");
  await settle();
  toggleSpeechPause();
  held.get(second!)!();
  await settle();
  await settle();
  expect(asked).not.toContain("Next reply.");
});

it("plays a stretch's first audio while the rest of it is still being made", async () => {
  const wav = new Uint8Array(silentWav());
  let send!: ReadableStreamDefaultController<Uint8Array>;
  streamed.set("A long first sentence.", new ReadableStream({ start: (controller) => { send = controller; } }));
  speak("r:1", "A long first sentence.", "alba");
  // the header and a quarter second of its samples: a piece to play
  send.enqueue(wav.subarray(0, 44 + 12_000));
  for (const deadline = Date.now() + 2000; sources.length === 0 && Date.now() < deadline;) await Bun.sleep(5);
  expect(sources.length).toBe(1);
  send.enqueue(wav.subarray(44 + 12_000));
  send.close();
  for (const deadline = Date.now() + 2000; sources.length < 2 && Date.now() < deadline;) await Bun.sleep(5);
  expect(sources.length).toBe(2);
});

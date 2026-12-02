import { afterAll, beforeAll, beforeEach, expect, it } from "bun:test";
import { dropSpeech, queueSpeech, speak, speechBusy, speechChunks, stopSpeech, toggleSpeechPause } from "./speech.ts";
import { fakeBuffer, silentWav } from "./speech.fixture.ts";

type Source = { onended: (() => void) | null; connect(): void; start(): void; stop(): void };
let sources: Source[] = [];
let audioState: "running" | "suspended";
class FakeAudioContext {
  get state() { return audioState; }
  currentTime = 0;
  destination = {};
  async resume() { audioState = "running"; }
  async suspend() { audioState = "suspended"; }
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
    const body = streamed.get(text) ?? new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(silentWav()));
        controller.close();
      },
    });
    return new Response(body);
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

async function waitFor(ready: () => boolean, description: string): Promise<void> {
  const deadline = Date.now() + 1000;
  while (!ready()) {
    if (Date.now() > deadline) throw new Error(`Speech did not ${description}`);
    await Bun.sleep(5);
  }
}

async function starts(index: number): Promise<Source> {
  await waitFor(() => sources[index] !== undefined, `start source ${index}`);
  return sources[index]!;
}

/** Finish the chosen reply and observe the queue advance or become idle. */
async function ends(index: number, more: boolean): Promise<void> {
  (await starts(index)).onended!();
  if (more) await starts(index + 1);
  else await waitFor(() => !speechBusy(), "become idle");
}

it("reads queued replies one at a time, in the order they ended", async () => {
  queueSpeech("pc:a", "a:1", "First reply.", "alba");
  queueSpeech("pc:b", "b:1", "Second reply.", "alba");
  queueSpeech("pc:a", "a:2", "Third reply.", "alba");
  await starts(0);
  expect(asked).toEqual(["First reply."]);
  await ends(0, true);
  expect(asked).toEqual(["First reply.", "Second reply."]);
  await ends(1, true);
  expect(asked).toEqual(["First reply.", "Second reply.", "Third reply."]);
});

it("queues a reply once, however often it is asked for", async () => {
  queueSpeech("pc:a", "a:once", "Only once.", "alba");
  queueSpeech("pc:b", "b:wait", "Waiting.", "alba");
  queueSpeech("pc:b", "b:wait", "Waiting.", "alba");
  await ends(0, true);
  await ends(1, false);
  expect(asked).toEqual(["Only once.", "Waiting."]);
});

it("drops the queue when a speaker button is tapped, and reads only the tapped reply", async () => {
  queueSpeech("pc:a", "a:3", "Queued one.", "alba");
  queueSpeech("pc:b", "b:3", "Queued two.", "alba");
  await starts(0);
  speak("c:1", "Tapped reply.", "alba");
  await ends(1, false);
  expect(asked).toEqual(["Queued one.", "Tapped reply."]);
});

it("drops the queue on Stop", async () => {
  queueSpeech("pc:a", "a:4", "Before stop.", "alba");
  queueSpeech("pc:b", "b:4", "Never read.", "alba");
  const stopped = await starts(0);
  stopSpeech();
  expect(speechBusy()).toBe(false);
  expect(asked).toEqual(["Before stop."]);
  stopped.onended!();
  queueSpeech("pc:a", "a:after-stop", "After stop.", "alba");
  await ends(1, false);
  expect(asked).toEqual(["Before stop.", "After stop."]);
});

it("stops an agent's reply and drops its queued ones when it works again, and reads the next agent's", async () => {
  queueSpeech("pc:a", "a:5", "Agent a speaks.", "alba");
  queueSpeech("pc:a", "a:6", "Agent a again.", "alba");
  queueSpeech("pc:b", "b:5", "Agent b speaks.", "alba");
  await starts(0);
  dropSpeech("pc:a");
  await starts(1);
  expect(asked).toEqual(["Agent a speaks.", "Agent b speaks."]);
  await ends(1, false);
  expect(asked).toEqual(["Agent a speaks.", "Agent b speaks."]);
});

it("drops only the queued replies of an agent that is not being read", async () => {
  queueSpeech("pc:b", "b:7", "Agent b first.", "alba");
  queueSpeech("pc:a", "a:7", "Agent a dropped.", "alba");
  queueSpeech("pc:c", "c:7", "Agent c after.", "alba");
  dropSpeech("pc:a");
  await ends(0, true);
  expect(asked).toEqual(["Agent b first.", "Agent c after."]);
});

it("opens a reply with its agent's intro, but not one right after the same agent's, nor where nobody needs it", async () => {
  const intro = (words: string | null) => () => words;
  queueSpeech("pc:a", "a:10", "First reply.", "alba", intro("Hey, it's pi from ovis."));
  queueSpeech("pc:b", "b:10", "Second reply.", "alba", intro("Hey, it's Codex from web."));
  queueSpeech("pc:b", "b:11", "Third reply.", "alba", intro("Hey, it's Codex from web."));
  queueSpeech("pc:a", "a:11", "Fourth reply.", "alba", intro(null));
  await starts(1);
  expect(asked).toEqual(["Hey, it's pi from ovis.", "First reply."]);
  // a reply is over once its last stretch has played
  (await starts(1)).onended!();
  await starts(3);
  expect(asked.slice(2)).toEqual(["Hey, it's Codex from web.", "Second reply."]);
  await ends(3, true);
  await ends(4, true);
  await ends(5, false);
  expect(asked.slice(4)).toEqual(["Third reply.", "Fourth reply."]);
  // the queue ran dry, but the reply just before was still this agent's
  queueSpeech("pc:a", "a:12", "Fifth reply.", "alba", intro("Hey, it's pi from ovis."));
  await starts(6);
  expect(asked.slice(6)).toEqual(["Fifth reply."]);
});

it("keeps a reply paused while its later words arrive, the next one waiting", async () => {
  const reply = "Opening words of a long reply. Then its second sentence. And its third one.";
  const [, second] = speechChunks(reply);
  held.set(second!, () => {});
  queueSpeech("pc:a", "a:9", reply, "alba");
  queueSpeech("pc:b", "b:9", "Next reply.", "alba");
  await starts(0);
  toggleSpeechPause();
  held.get(second!)!();
  await starts(1);
  expect(audioState).toBe("suspended");
  expect(asked).not.toContain("Next reply.");
});

it("plays a stretch's first audio while the rest of it is still being made", async () => {
  const wav = new Uint8Array(silentWav());
  let send!: ReadableStreamDefaultController<Uint8Array>;
  streamed.set("A long first sentence.", new ReadableStream({ start: (controller) => { send = controller; } }));
  speak("r:1", "A long first sentence.", "alba");
  // the header and a quarter second of its samples: a piece to play
  send.enqueue(wav.subarray(0, 44 + 12_000));
  await starts(0);
  expect(sources.length).toBe(1);
  send.enqueue(wav.subarray(44 + 12_000));
  send.close();
  await starts(1);
  expect(sources.length).toBe(2);
});

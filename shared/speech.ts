/**
 * Read aloud: POST /api/speech `{ text, voice }` answers one stretch of an agent's reply as WAV streamed as it is made, by
 * Kyutai's Pocket TTS on the server (server/speech.ts). The browser splits a reply into stretches and asks for the next
 * while the last one plays (src/lib/speech.ts).
 */

/** Pocket TTS's built-in English voices; the first is the default. */
export const SPEECH_VOICES = [
  "alba", "anna", "azelma", "bill_boerst", "caro_davy", "charles", "cosette", "eponine", "eve", "fantine", "george",
  "jane", "jean", "javert", "marius", "mary", "michael", "paul", "peter_yearsley", "stuart_bell", "vera",
] as const;
export type SpeechVoice = (typeof SPEECH_VOICES)[number];
export const SPEECH_DEFAULT_VOICE: SpeechVoice = "alba";

/** The longest stretch one request may carry; the browser's stretches stay well under it. */
export const SPEECH_MAX_CHARS = 1000;

export interface SpeechRequest { text: string; voice: SpeechVoice }

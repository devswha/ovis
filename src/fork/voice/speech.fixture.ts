/** What read aloud's tests answer for /api/speech: a second of silence as the engine streams it, 16-bit mono WAV. */
export function silentWav(rate = 24_000): ArrayBuffer {
  const wav = new ArrayBuffer(44 + rate * 2);
  const view = new DataView(wav);
  const word = (at: number, text: string) => [...text].forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)));
  word(0, "RIFF"); view.setUint32(4, wav.byteLength - 8, true); word(8, "WAVE"); word(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  word(36, "data"); view.setUint32(40, wav.byteLength - 44, true);
  return wav;
}

/** An AudioBuffer as the fake contexts make it: its length in seconds and its samples. */
export const fakeBuffer = (channels: number, frames: number, rate: number) => ({ duration: frames / rate, length: frames, getChannelData: () => new Float32Array(frames) });

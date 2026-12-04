import { expect, it } from "bun:test";
import { OutputZstd } from "../server/output-zstd.ts";
import { offersZstd, TERMINAL_ZSTD, zstdStream } from "./terminal-zstd.ts";

it("takes only the app's own offer: an older app's missing field and any other codec keep plain frames", () => {
  expect(offersZstd(TERMINAL_ZSTD)).toBe(true);
  for (const other of [undefined, null, "", "gzip", "ZSTD", ["zstd"], { codec: "zstd" }, 1]) expect(offersZstd(other)).toBe(false);
});

it("decodes each frame the server compresses whole on its arrival, byte for byte, in a stream that refers back across frames", () => {
  const server = new OutputZstd();
  const app = zstdStream();
  let seq = "";
  for (let n = 1; n <= 20_000; n++) seq += `${n}\r\n`;
  const frames = [
    "\x1b[?1049h\x1b[2J\x1b[1;1H",
    seq.slice(0, 40 * 1024),
    "한글 출력 🚀🎉 가나다라 ".repeat(2_000),
    seq.slice(40 * 1024),
    "x",
    "\x1b[31mred\x1b[0m\r\n".repeat(50),
  ];
  let sent = 0;
  try {
    for (const frame of frames) {
      const wire = server.compressBase64(frame);
      sent += wire.length;
      expect(app(wire)).toBe(frame);
    }
  } finally {
    server.close();
  }
  expect(sent * 8).toBeLessThan(frames.join("").length);
});

it("refuses bytes that are not a zstd stream, so the app attaches again rather than draw them", () => {
  expect(() => zstdStream()(Buffer.from("plain terminal text").toString("base64"))).toThrow();
});

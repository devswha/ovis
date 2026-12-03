import { expect, it } from "bun:test";
import { ContentMessage, MAX_CONTENT_BLOCK_BYTES } from "./fap-content.ts";

it("refuses a picture or a sound with no data", () => {
  for (const type of ["image", "audio"]) {
    expect(ContentMessage.parse([{ type, mime_type: `${type}/x`, data: "" }])).toMatchObject({ kind: "error", error: { code: "invalid_arguments", details: { index: 0 } } });
  }
});

it("counts a block's _meta toward its size limit", () => {
  const block = { type: "image", mime_type: "image/png", data: "eA==", _meta: { note: "x".repeat(MAX_CONTENT_BLOCK_BYTES) } };
  expect(ContentMessage.parse([block])).toMatchObject({ kind: "error", error: { code: "message_too_large", details: { index: 0, type: "image", limit: MAX_CONTENT_BLOCK_BYTES } } });
});

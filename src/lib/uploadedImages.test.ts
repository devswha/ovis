import { expect, test } from "bun:test";

import { userMessageImages } from "./chatImages.ts";
import { rememberUploadedImage, uploadedImageUrl } from "./uploadedImages.ts";

const t = ((key: string) => key) as Parameters<typeof userMessageImages>[4];
const path = "/work/.ovis/paste-20261202-080000-0a1b2c3d.png";

test("a user turn draws an image this page uploaded from its own copy, and others from the server", () => {
  rememberUploadedImage("local", "p1", path, new Blob(["png"], { type: "image/png" }));
  const [image] = userMessageImages("local", "p1", [], `look @${path}`, t).images;
  expect(image?.src.startsWith("blob:")).toBe(true);
  // another pane's turn naming the same path is not this upload
  expect(userMessageImages("local", "p2", [], `look @${path}`, t).images[0]?.src.startsWith("blob:")).toBe(false);
});

test("a file the browser cannot draw is left to the server", () => {
  rememberUploadedImage("local", "p1", "/work/.ovis/IMG-20261202-080000-0a1b2c3d.heic", new Blob(["heic"], { type: "image/heic" }));
  rememberUploadedImage("local", "p1", "/work/.ovis/site.zip", new Blob(["zip"], { type: "application/zip" }));
  expect(uploadedImageUrl("local", "p1", "/work/.ovis/IMG-20261202-080000-0a1b2c3d.heic")).toBeNull();
  expect(uploadedImageUrl("local", "p1", "/work/.ovis/site.zip")).toBeNull();
});

test("only the last uploads are kept", () => {
  for (let i = 0; i < 30; i++) rememberUploadedImage("m", "p", `/w/${i}.png`, new Blob(["x"], { type: "image/png" }));
  expect(uploadedImageUrl("m", "p", "/w/0.png")).toBeNull();
  expect(uploadedImageUrl("m", "p", "/w/29.png")).not.toBeNull();
});

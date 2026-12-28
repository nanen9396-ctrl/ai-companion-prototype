import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const userFacingFiles = [
  "../src/productConfig.js",
  "../api/chat.js",
  "../miniprogram/app.js",
  "../miniprogram/pages/home/index.js",
  "../miniprogram/pages/me/index.wxml",
  "../miniprogram/pages/record/index.js",
  "./fixtures/companion.env",
];

test("the companion is consistently named Nan Yu in every client and prompt default", async () => {
  const sources = await Promise.all(
    userFacingFiles.map(async (path) => ({ path, source: await readFile(new URL(path, import.meta.url), "utf8") })),
  );

  for (const { path, source } of sources) {
    assert.doesNotMatch(source, /夏萧因/, `${path} still contains the retired character name`);
  }
  assert.match(sources[0].source, /VITE_COMPANION_NAME\s*\|\|\s*"南屿"/);
  assert.match(sources[1].source, /COMPANION_NAME\s*\|\|\s*"南屿"/);
});

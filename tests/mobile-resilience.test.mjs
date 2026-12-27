import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { chatErrorMessage } from "../src/chatErrors.js";

test("offline chat failures use a friendly retry message", () => {
  assert.match(chatErrorMessage(new TypeError("Failed to fetch"), false), /网络/);
  assert.match(chatErrorMessage(new TypeError("Failed to fetch"), false), /再发一次/);
  assert.doesNotMatch(chatErrorMessage(new TypeError("Failed to fetch"), false), /Failed to fetch|DeepSeek/);
});

test("typed usage errors keep their actionable server message", () => {
  assert.equal(
    chatErrorMessage({ code: "ANONYMOUS_LIMIT_REACHED", message: "请先激活" }, true),
    "请先激活",
  );
});

test("mobile home keeps composer and navigation in the viewport safe area", async () => {
  const css = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
  assert.match(css, /@media \(max-width: 430px\)[\s\S]*?\.tab-home \.composer\s*{[\s\S]*?position:\s*fixed/i);
  assert.match(css, /\.bottom-nav\s*{[\s\S]*?position:\s*fixed/i);
  assert.match(css, /env\(safe-area-inset-bottom\)/i);
  assert.match(css, /\.model-stage\s*{[\s\S]*?min-height:\s*clamp\(/i);
});

test("home hero is a layered, keyboard-accessible cinematic scene", async () => {
  const [source, css] = await Promise.all([
    readFile(new URL("../src/App.jsx", import.meta.url), "utf8"),
    readFile(new URL("../src/styles.css", import.meta.url), "utf8"),
  ]);

  assert.match(source, /home-scene-background/);
  assert.match(source, /home-scene-character/);
  assert.match(source, /home-weather-layer/);
  assert.match(source, /onKeyDown=\{handleHomePortraitKeyDown\}/);
  assert.match(source, /tabIndex="0"/);
  assert.match(css, /\.home-scene-character/);
  assert.match(css, /\.weather-rain/);
  assert.match(css, /prefers-reduced-motion[\s\S]*?\.home-scene-character/i);
});

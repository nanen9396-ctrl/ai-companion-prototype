import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

import {
  backgroundMusicVolume,
  getRandomPlaylistIndex,
  livingAudioTracks,
} from "../src/livingAudio.js";

test("background music starts quietly and avoids immediately repeating the last track", () => {
  assert.ok(backgroundMusicVolume <= 0.07);
  assert.equal(getRandomPlaylistIndex(livingAudioTracks.length, 0, () => 0), 1);
  assert.equal(getRandomPlaylistIndex(livingAudioTracks.length, 2, () => 0.99), 3);
  assert.equal(getRandomPlaylistIndex(1, 0, () => 0), 0);
});

test("Supabase telemetry never extends the user-facing database request", async () => {
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const previousFetch = globalThis.fetch;
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_secret_test_key";

  let releaseTelemetry;
  const telemetryGate = new Promise((resolve) => {
    releaseTelemetry = resolve;
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes("/api_events")) {
      await telemetryGate;
      return { ok: true, status: 201, json: async () => null };
    }
    return { ok: true, status: 200, json: async () => [{ id: "profile-1" }] };
  };

  try {
    const { supabaseRequest } = await import("../server/models/supabase.js");
    const request = supabaseRequest("user_profiles?limit=1");
    const result = await Promise.race([
      request,
      new Promise((resolve) => setTimeout(() => resolve("telemetry-blocked-request"), 40)),
    ]);
    releaseTelemetry();
    await request;
    assert.notEqual(result, "telemetry-blocked-request");
    assert.equal(result[0].id, "profile-1");
  } finally {
    releaseTelemetry?.();
    globalThis.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey;
  }
});

test("the application uses a wide desktop canvas and full-width mobile chrome", async () => {
  const css = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

  assert.doesNotMatch(css, /\.app-home\s*\{[^}]*max-width:\s*390px/s);
  assert.match(css, /\.app-home\s*\{[^}]*max-width:\s*(?:1080|1120|1200)px/s);
  assert.match(css, /@media \(max-width: 430px\)[\s\S]*?\.bottom-nav\s*\{[^}]*width:\s*100%/);
  assert.match(css, /@media \(min-width: 768px\)/);
  assert.match(html, /viewport-fit=cover/);
});

test("chat bootstrap data is loaded concurrently and room motion stays responsive", async () => {
  const chat = await readFile(new URL("../api/chat.js", import.meta.url), "utf8");
  const houseCss = await readFile(new URL("../src/living-house.css", import.meta.url), "utf8");

  assert.match(chat, /Promise\.all\(\[\s*getUserProfile\(userId\),\s*body.livingContext[^,]+getUserState\(userId\),\s*needsDevices \? listDevices\(userId\)/s);
  assert.match(houseCss, /transition:\s*transform\s+(?:180|200|220|240|260)ms/);
});

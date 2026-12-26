import assert from "node:assert/strict";
import { test } from "node:test";
import { voiceDemoPhase } from "../shared/voiceDemo.js";

test("voice demo accepts ordered local events and can stop, replay or reset", () => {
  const next = (phase, type) => voiceDemoPhase(phase, { version: 1, type });
  assert.equal(next("idle", "finish"), "idle");
  assert.equal(next("idle", "start"), "capturing");
  assert.equal(next("capturing", "play"), "capturing");
  assert.equal(next("capturing", "finish"), "ready");
  assert.equal(next("ready", "play"), "playing");
  assert.equal(next("playing", "ended"), "ready");
  assert.equal(next("playing", "stop"), "ready");
  for (const phase of ["capturing", "ready", "playing"]) {
    assert.equal(next(phase, "reset"), "idle");
  }
  assert.equal(voiceDemoPhase("idle", { version: 2, type: "start" }), "idle");
});

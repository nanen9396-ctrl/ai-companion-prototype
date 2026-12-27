import assert from "node:assert/strict";
import test from "node:test";

import {
  createOpaqueToken,
  hashSessionToken,
  isSessionActive,
  publicSession,
  sessionDeviceLabel,
} from "../server/models/session.js";

test("opaque session tokens contain no user data and are stored by hash", () => {
  const token = createOpaqueToken(Buffer.alloc(32, 7));
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(token.includes("user_"), false);
  assert.match(hashSessionToken(token), /^[a-f0-9]{64}$/);
  assert.notEqual(hashSessionToken(token), token);
});

test("revoked and expired sessions are rejected", () => {
  const now = Date.parse("2026-07-15T12:00:00.000Z");
  assert.equal(isSessionActive({ expires_at: "2026-07-16T12:00:00.000Z", revoked_at: null }, now), true);
  assert.equal(isSessionActive({ expires_at: "2026-07-14T12:00:00.000Z", revoked_at: null }, now), false);
  assert.equal(isSessionActive({ expires_at: "2026-07-16T12:00:00.000Z", revoked_at: "2026-07-15T11:00:00.000Z" }, now), false);
});

test("public session data never exposes token hashes", () => {
  const value = publicSession({
    id: "ses_1",
    user_id: "user_1",
    token_hash: "secret-hash",
    device_label: "iPhone",
    created_at: "2026-07-15T10:00:00.000Z",
    last_used_at: "2026-07-15T11:00:00.000Z",
    expires_at: "2026-08-14T10:00:00.000Z",
  });
  assert.deepEqual(value, {
    id: "ses_1",
    deviceLabel: "iPhone",
    createdAt: "2026-07-15T10:00:00.000Z",
    lastUsedAt: "2026-07-15T11:00:00.000Z",
    expiresAt: "2026-08-14T10:00:00.000Z",
  });
  assert.equal("token_hash" in value, false);
  assert.equal("user_id" in value, false);
});

test("session device labels stay coarse and non-identifying", () => {
  assert.equal(sessionDeviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), "iPhone");
  assert.equal(sessionDeviceLabel("Mozilla/5.0 (Linux; Android 15; Pixel)"), "Android");
  assert.equal(sessionDeviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "Windows");
  assert.equal(sessionDeviceLabel(""), "未知设备");
});

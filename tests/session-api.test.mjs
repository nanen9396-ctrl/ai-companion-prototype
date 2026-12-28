import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";

const storePath = join(tmpdir(), `ai-companion-session-test-${process.pid}.json`);
process.env.AI_COMPANION_STORE_PATH = storePath;
process.env.ACTIVATION_CODES = "SESSION-TEST-CODE";
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const activateHandler = (await import("../api/activate.js")).default;
const accountHandler = (await import("../api/account.js")).default;
const sessionHandler = (await import("../api/session.js")).default;

function invoke(handler, { method = "GET", body, token, url = "/api/test" } = {}) {
  const req = {
    method,
    body,
    url,
    headers: {
      "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  };
  const result = { statusCode: 200, body: null, headers: {} };
  const res = {
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(value) {
      result.body = value;
      return value;
    },
    setHeader(name, value) {
      result.headers[name] = value;
    },
  };
  return Promise.resolve(handler(req, res)).then(() => result);
}

test("activation sessions can be renewed and revoked", async () => {
  const activation = await invoke(activateHandler, {
    method: "POST",
    body: { code: "SESSION-TEST-CODE" },
    url: "/api/activate",
  });
  assert.equal(activation.statusCode, 200);
  assert.match(activation.body.sessionToken, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(activation.body.sessionExpiresAt);

  const token = activation.body.sessionToken;
  const listed = await invoke(sessionHandler, { token, url: "/api/session" });
  assert.equal(listed.statusCode, 200);
  assert.equal(listed.body.sessions.length, 1);
  assert.equal(listed.body.sessions[0].current, true);
  assert.equal(listed.body.sessions[0].deviceLabel, "iPhone");

  const profile = await invoke(accountHandler, {
    method: "PATCH",
    token,
    body: { profile: { nickname: "测试用户", location: "郑州", conversation_style: "温柔" } },
    url: "/api/account",
  });
  assert.equal(profile.statusCode, 200);
  assert.equal(profile.body.profile.nickname, "测试用户");

  const renewed = await invoke(sessionHandler, { method: "PATCH", token, url: "/api/session" });
  assert.equal(renewed.statusCode, 200);
  assert.equal(renewed.body.sessionToken, token);

  const revoked = await invoke(sessionHandler, { method: "DELETE", token, url: "/api/session" });
  assert.equal(revoked.statusCode, 200);
  assert.equal(revoked.body.current, true);

  const rejected = await invoke(accountHandler, { token, url: "/api/account" });
  assert.equal(rejected.statusCode, 401);
});

test.after(async () => {
  await rm(storePath, { force: true });
});

test("a signed session upgrades once and both credentials stay invalid after revocation", async () => {
  const { createSessionToken } = await import("../server/auth.js");
  const { readStore } = await import("../server/models/jsonStore.js");
  const user = (await readStore()).users[0];
  const token = createSessionToken(user);
  const replies = await Promise.all([invoke(sessionHandler, { token }), invoke(sessionHandler, { token })]);
  assert.equal(replies.filter(r => r.statusCode === 200).length, 1);
  const upgraded = replies.find(r => r.statusCode === 200).body.sessionToken;
  assert.ok(upgraded);
  assert.equal((await invoke(sessionHandler, { token })).statusCode, 401);
  assert.equal((await invoke(sessionHandler, { token: upgraded, method: "DELETE" })).statusCode, 200);
  for (const credential of [token, upgraded]) {
    assert.equal((await invoke(sessionHandler, { token: credential })).statusCode, 401);
  }
  const remaining = createSessionToken(user, { now: Date.now() - 1000 });
  assert.equal((await invoke(sessionHandler, { token: remaining, method: "DELETE" })).statusCode, 200);
  assert.equal((await invoke(sessionHandler, { token: remaining })).statusCode, 401);
});

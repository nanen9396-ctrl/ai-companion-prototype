import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";

const storePath = join(tmpdir(), `ai-companion-content-api-test-${process.pid}.json`);
process.env.AI_COMPANION_STORE_PATH = storePath;
process.env.ACTIVATION_CODES = "CONTENT-TEST-CODE";
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const activateHandler = (await import("../api/activate.js")).default;
const contentHandler = (await import("../api/content.js")).default;

function invoke(handler, { method = "GET", body, token, url = "/api/content" } = {}) {
  const req = {
    method,
    body,
    url,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  };
  const result = { statusCode: 200, body: null };
  const res = {
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(value) {
      result.body = value;
      return value;
    },
  };
  return Promise.resolve(handler(req, res)).then(() => result);
}

let sessionToken;

test.before(async () => {
  const activation = await invoke(activateHandler, {
    method: "POST",
    body: { code: "CONTENT-TEST-CODE" },
    url: "/api/activate",
  });
  sessionToken = activation.body.sessionToken;
});

test("content API requires a valid user session", async () => {
  const response = await invoke(contentHandler, { url: "/api/content?scene=kitchen" });
  assert.equal(response.statusCode, 401);
});

test("content API rejects unknown scenes", async () => {
  const response = await invoke(contentHandler, {
    token: sessionToken,
    url: "/api/content?scene=spaceship",
  });
  assert.equal(response.statusCode, 400);
  assert.match(response.body.error, /场景/);
});

test("content API returns a stable room catalog with an offline source", async () => {
  const first = await invoke(contentHandler, {
    token: sessionToken,
    url: "/api/content?scene=kitchen",
  });
  const second = await invoke(contentHandler, {
    token: sessionToken,
    url: "/api/content?scene=kitchen",
  });

  assert.equal(first.statusCode, 200);
  assert.equal(first.body.source, "fallback");
  assert.ok(first.body.items.length > 0 && first.body.items.length <= 4);
  assert.equal(first.body.items.every((item) => item.location.room === "kitchen"), true);
  assert.deepEqual(second.body.items.map((item) => item.id), first.body.items.map((item) => item.id));
});

test("content completion rejects oversized outcomes", async () => {
  const response = await invoke(contentHandler, {
    method: "POST",
    token: sessionToken,
    body: {
      contentId: "midnight-pasta",
      eventType: "completed",
      outcome: { note: "x".repeat(9000) },
    },
  });

  assert.equal(response.statusCode, 400);
  assert.match(response.body.error, /过大/);
});

test.after(async () => {
  await rm(storePath, { force: true });
});

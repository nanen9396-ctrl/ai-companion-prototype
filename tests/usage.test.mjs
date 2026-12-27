import assert from "node:assert/strict";
import test from "node:test";

import { createMemoryUsageStore, enforceChatUsage, fingerprintRequest } from "../server/usage.js";

test("fingerprintRequest is stable without storing raw request identity", () => {
  const req = {
    headers: {
      "x-anonymous-id": "52f2df42-d9ac-4c69-9651-17ed65c7ff38",
      "user-agent": "Prototype Test Browser",
      "x-forwarded-for": "203.0.113.8, 10.0.0.1",
    },
  };

  const first = fingerprintRequest(req, "test-secret");
  const second = fingerprintRequest(req, "test-secret");

  assert.equal(first, second);
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.equal(first.includes("203.0.113.8"), false);
});

test("memory usage store rejects requests beyond the limit", async () => {
  const store = createMemoryUsageStore();
  const input = { subjectHash: "subject", scope: "anonymous_chat_total", limit: 2, windowSeconds: 0, now: 1000 };

  assert.deepEqual(await store.consume(input), { allowed: true, remaining: 1, retryAfter: 0 });
  assert.deepEqual(await store.consume(input), { allowed: true, remaining: 0, retryAfter: 0 });
  assert.deepEqual(await store.consume(input), { allowed: false, remaining: 0, retryAfter: 0 });
});

test("memory usage store starts a new counter after a timed window", async () => {
  const store = createMemoryUsageStore();
  const base = { subjectHash: "subject", scope: "chat_minute", limit: 1, windowSeconds: 60 };

  assert.equal((await store.consume({ ...base, now: 1_000 })).allowed, true);
  assert.equal((await store.consume({ ...base, now: 30_000 })).allowed, false);
  assert.equal((await store.consume({ ...base, now: 61_000 })).allowed, true);
});

test("enforceChatUsage checks both minute and total limits for anonymous users", async () => {
  const calls = [];
  const consume = async (input) => {
    calls.push(input);
    return { allowed: true, remaining: input.limit - 1, retryAfter: 0 };
  };

  const result = await enforceChatUsage({
    req: { headers: { "x-anonymous-id": "anonymous-browser" } },
    consume,
    secret: "test-secret",
  });

  assert.deepEqual(calls.map(({ scope, limit }) => ({ scope, limit })), [
    { scope: "chat_minute", limit: 8 },
    { scope: "anonymous_chat_total", limit: 10 },
  ]);
  assert.equal(result.anonymousRemaining, 9);
});

test("enforceChatUsage returns a typed error when the free allowance is exhausted", async () => {
  const consume = async ({ scope }) =>
    scope === "chat_minute"
      ? { allowed: true, remaining: 7, retryAfter: 0 }
      : { allowed: false, remaining: 0, retryAfter: 0 };

  await assert.rejects(
    enforceChatUsage({ req: { headers: {} }, consume, secret: "test-secret" }),
    (error) => error.code === "ANONYMOUS_LIMIT_REACHED" && error.statusCode === 403,
  );
});

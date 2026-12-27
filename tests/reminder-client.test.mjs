import assert from "node:assert/strict";
import test from "node:test";

import {
  cancelTaskReminder,
  fetchDueReminders,
  upsertTaskReminder,
} from "../src/api/reminderClient.js";

function response(body = {}) {
  return { ok: true, json: async () => body };
}

test("reminder client authenticates and serializes durable task fields", async () => {
  const calls = [];
  const fetchImpl = async (...args) => { calls.push(args); return response({ reminder: {} }); };
  await upsertTaskReminder("token", { id: 7, title: "喝水", note: "" }, "2026-07-16T12:00:00.000Z", "Asia/Shanghai", fetchImpl);

  const [url, options] = calls[0];
  assert.equal(url, "/api/reminders");
  assert.equal(options.headers.Authorization, "Bearer token");
  assert.deepEqual(JSON.parse(options.body), {
    action: "upsert",
    task: { id: "7", title: "喝水", note: "", triggerAt: "2026-07-16T12:00:00.000Z", timezone: "Asia/Shanghai" },
  });
});

test("reminder client requests due notifications and cancels by task id", async () => {
  const calls = [];
  const fetchImpl = async (...args) => { calls.push(args); return response({ notifications: [] }); };
  await fetchDueReminders("token", "2026-07-16T12:00:00.000Z", fetchImpl);
  await cancelTaskReminder("token", "task-1", fetchImpl);

  assert.match(calls[0][0], /dueBefore=/);
  assert.equal(calls[1][0], "/api/reminders?taskId=task-1");
  assert.equal(calls[1][1].method, "DELETE");
});

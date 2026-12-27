import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";

const storePath = join(tmpdir(), `ai-companion-reminders-test-${process.pid}.json`);
process.env.AI_COMPANION_STORE_PATH = storePath;
process.env.ACTIVATION_CODES = "REMINDER-TEST-CODE";
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const activateHandler = (await import("../api/activate.js")).default;
const remindersHandler = (await import("../api/reminders.js")).default;

function invoke(handler, { method = "GET", body, token, url = "/api/reminders" } = {}) {
  const result = { statusCode: 200, body: null };
  const req = { method, body, url, headers: token ? { authorization: `Bearer ${token}` } : {} };
  const res = {
    status(code) { result.statusCode = code; return this; },
    json(value) { result.body = value; return value; },
  };
  return Promise.resolve(handler(req, res)).then(() => result);
}

let token;

test.before(async () => {
  const activation = await invoke(activateHandler, {
    method: "POST",
    body: { code: "REMINDER-TEST-CODE" },
    url: "/api/activate",
  });
  token = activation.body.sessionToken;
});

test("reminders require authentication", async () => {
  const response = await invoke(remindersHandler);
  assert.equal(response.statusCode, 401);
});

test("due reminders are durable, idempotent, snoozable and acknowledgeable", async () => {
  const triggerAt = new Date(Date.now() - 60_000).toISOString();
  const created = await invoke(remindersHandler, {
    method: "POST",
    token,
    body: { action: "upsert", task: { id: "task-evening-tea", title: "泡一杯茶", note: "", triggerAt, timezone: "Asia/Shanghai" } },
  });
  assert.equal(created.statusCode, 200);
  assert.equal(created.body.reminder.status, "pending");

  const firstDue = await invoke(remindersHandler, { token, url: `/api/reminders?dueBefore=${encodeURIComponent(new Date().toISOString())}` });
  const secondDue = await invoke(remindersHandler, { token, url: `/api/reminders?dueBefore=${encodeURIComponent(new Date().toISOString())}` });
  assert.equal(firstDue.body.notifications.length, 1);
  assert.equal(secondDue.body.notifications.length, 1);
  assert.equal(secondDue.body.notifications[0].id, firstDue.body.notifications[0].id);

  const reminderId = firstDue.body.notifications[0].reminderId;
  const snoozed = await invoke(remindersHandler, {
    method: "POST",
    token,
    body: { action: "snooze", reminderId, minutes: 10 },
  });
  assert.equal(snoozed.body.reminder.status, "pending");
  assert.equal(snoozed.body.reminder.snooze_count, 1);

  const acknowledged = await invoke(remindersHandler, {
    method: "POST",
    token,
    body: { action: "acknowledge", reminderId },
  });
  assert.equal(acknowledged.body.reminder.status, "acknowledged");
});

test("deleting a task cancels its pending reminder", async () => {
  const triggerAt = new Date(Date.now() + 3_600_000).toISOString();
  await invoke(remindersHandler, {
    method: "POST",
    token,
    body: { action: "upsert", task: { id: "task-delete-me", title: "待删除", triggerAt, timezone: "Asia/Shanghai" } },
  });
  const removed = await invoke(remindersHandler, { method: "DELETE", token, url: "/api/reminders?taskId=task-delete-me" });
  assert.equal(removed.statusCode, 200);
  assert.equal(removed.body.cancelled, true);
});

test("multiple reminders becoming due together keep every notification", async () => {
  const triggerAt = new Date(Date.now() - 60_000).toISOString();
  for (const id of ["task-due-a", "task-due-b"]) {
    await invoke(remindersHandler, {
      method: "POST",
      token,
      body: { action: "upsert", task: { id, title: id, triggerAt, timezone: "Asia/Shanghai" } },
    });
  }
  const due = await invoke(remindersHandler, { token, url: `/api/reminders?dueBefore=${encodeURIComponent(new Date().toISOString())}` });
  const taskIds = due.body.notifications.map((item) => item.metadata.taskId);
  assert.equal(taskIds.includes("task-due-a"), true);
  assert.equal(taskIds.includes("task-due-b"), true);
});

test.after(async () => {
  await rm(storePath, { force: true });
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("reminder migration protects durable jobs and notifications", async () => {
  const sql = await readFile(new URL("../migrations/016_reminder_jobs.sql", import.meta.url), "utf8");

  assert.match(sql, /create table if not exists reminder_jobs/i);
  assert.match(sql, /create table if not exists user_notifications/i);
  assert.match(sql, /unique\s*\(idempotency_key\)/i);
  assert.match(sql, /references users\(id\) on delete cascade/i);
  assert.match(sql, /alter table reminder_jobs enable row level security/i);
  assert.match(sql, /revoke all on table reminder_jobs, user_notifications from anon, authenticated/i);
  assert.match(sql, /grant select, insert, update, delete on table reminder_jobs, user_notifications to service_role/i);
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("reminder notification foreign key has a covering index", async () => {
  const sql = await readFile(new URL("../migrations/018_reminder_notification_index.sql", import.meta.url), "utf8");
  assert.match(sql, /create index if not exists user_notifications_reminder_id_idx/i);
  assert.match(sql, /on user_notifications\(reminder_id\)/i);
});

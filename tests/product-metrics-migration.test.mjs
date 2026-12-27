import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("product metrics migration defines private idempotent events and daily rates", async () => {
  const sql = await readFile(new URL("../migrations/017_product_metrics.sql", import.meta.url), "utf8");

  assert.match(sql, /create table if not exists product_events/i);
  assert.match(sql, /event_key text not null unique/i);
  assert.match(sql, /create or replace view product_metrics_daily/i);
  assert.match(sql, /content_completion_rate_percent/i);
  assert.match(sql, /return_rate_percent/i);
  assert.match(sql, /repeat_rate_percent/i);
  assert.match(sql, /alter table product_events enable row level security/i);
  assert.match(sql, /revoke all on table product_events from anon, authenticated/i);
  assert.doesNotMatch(sql, /chat_text|message_text|activation_code/i);
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("shop purchases are durable, private and fulfilled atomically", async () => {
  const sql = await readFile(
    new URL("../migrations/022_heart_shop_purchases.sql", import.meta.url),
    "utf8",
  );

  assert.match(sql, /create table if not exists user_shop_items/i);
  assert.match(sql, /alter table user_shop_items enable row level security/i);
  assert.match(sql, /revoke all on table user_shop_items from anon, authenticated/i);
  assert.match(sql, /add column if not exists user_id text references users\(id\)/i);
  assert.match(sql, /create(?: or replace)? function fulfill_alipay_order/i);
  assert.match(sql, /insert into user_shop_items/i);
  assert.match(sql, /delete from user_shop_items/i);
  assert.match(sql, /grant execute on function fulfill_alipay_order/i);
});

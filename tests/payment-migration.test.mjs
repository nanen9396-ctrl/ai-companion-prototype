import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("Alipay orders are private and fulfillment issues one activation code atomically", async () => {
  const sql = await readFile(new URL("../migrations/019_alipay_payment_orders.sql", import.meta.url), "utf8");

  assert.match(sql, /create table if not exists payment_orders/i);
  assert.match(sql, /checkout_token_hash text not null unique/i);
  assert.match(sql, /amount_cents integer not null check \(amount_cents = 500\)/i);
  assert.match(sql, /alter table payment_orders enable row level security/i);
  assert.match(sql, /revoke all on table payment_orders from anon, authenticated/i);
  assert.match(sql, /for update/i);
  assert.match(sql, /insert into activation_codes/i);
  assert.match(sql, /revoke all on function fulfill_alipay_order/i);
  assert.match(sql, /grant execute on function fulfill_alipay_order/i);
});

test("refund completion revokes access and order closing is atomic", async () => {
  const sql = await readFile(new URL("../migrations/021_alipay_refunds_and_closing.sql", import.meta.url), "utf8");

  assert.match(sql, /refund_request_no text/i);
  assert.match(sql, /create or replace function refund_alipay_order/i);
  assert.match(sql, /for update/i);
  assert.match(sql, /update activation_codes[\s\S]*status = 'revoked'/i);
  assert.match(sql, /update users[\s\S]*status = 'revoked'/i);
  assert.match(sql, /update sessions[\s\S]*revoked_at/i);
  assert.match(sql, /create or replace function close_alipay_order/i);
  assert.match(sql, /revoke all on function refund_alipay_order/i);
  assert.match(sql, /grant execute on function close_alipay_order/i);
});

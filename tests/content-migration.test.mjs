import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("content catalog migration protects data and seeds the built-in catalog", async () => {
  const sql = await readFile(new URL("../migrations/012_content_catalog.sql", import.meta.url), "utf8");

  assert.match(sql, /create table if not exists content_items/i);
  assert.match(sql, /create table if not exists content_exposures/i);
  assert.match(sql, /references users\(id\) on delete cascade/i);
  assert.match(sql, /unique\s*\(idempotency_key\)/i);
  assert.match(sql, /alter table content_items enable row level security/i);
  assert.match(sql, /alter table content_exposures enable row level security/i);
  assert.match(sql, /revoke all on table content_items, content_exposures from anon, authenticated/i);
  assert.match(sql, /grant select, insert, update, delete on table content_items, content_exposures to service_role/i);

  const seedBlock = sql.match(/insert into content_items[\s\S]+?values([\s\S]+?)on conflict/i)?.[1] || "";
  const seededIds = [...seedBlock.matchAll(/\('([a-z0-9-]+)',\s*'[^']+',\s*'(?:living|kitchen|wardrobe|balcony|bedroom)'/gi)]
    .map((match) => match[1]);
  assert.equal(new Set(seededIds).size, 24);
});

test("content exposure foreign keys have a covering content index", async () => {
  const sql = await readFile(new URL("../migrations/013_content_exposure_content_index.sql", import.meta.url), "utf8");
  assert.match(sql, /create index if not exists content_exposures_content_idx\s+on content_exposures\(content_id\)/i);
});

test("content expansion adds sixteen complete playable events", async () => {
  const sql = await readFile(new URL("../migrations/014_expand_content_catalog.sql", import.meta.url), "utf8");
  const seedBlock = sql.match(/insert into content_items[\s\S]+?values([\s\S]+?)on conflict/i)?.[1] || "";
  const ids = [...seedBlock.matchAll(/\(\s*'([a-z0-9-]+)',\s*'[^']+',\s*'(?:living|kitchen|wardrobe|bedroom)'/gi)]
    .map((match) => match[1]);

  assert.equal(new Set(ids).size, 16);
  assert.equal((seedBlock.match(/"location"/g) || []).length, 16);
  assert.equal((seedBlock.match(/"options"/g) || []).length, 16);
  assert.equal((seedBlock.match(/"memory"/g) || []).length, 16);
  assert.equal((seedBlock.match(/"keepsake"/g) || []).length, 16);
});

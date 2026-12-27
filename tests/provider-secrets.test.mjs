import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("provider credentials are stored in Supabase Vault behind service-role RPCs", async () => {
  const sql = await readFile(new URL("../migrations/015_edge_provider_vault.sql", import.meta.url), "utf8");

  assert.match(sql, /vault\.create_secret/i);
  assert.match(sql, /vault\.update_secret/i);
  assert.match(sql, /vault\.decrypted_secrets/i);
  assert.match(sql, /p_name not in \('DEEPSEEK_API_KEY', 'DEEPSEEK_MODEL', 'QWEATHER_API_KEY', 'QWEATHER_API_HOST'\)/i);
  assert.match(sql, /revoke all on function upsert_provider_secret/i);
  assert.match(sql, /grant execute on function get_provider_secrets\(\) to service_role/i);
  assert.doesNotMatch(sql, /sk-[A-Za-z0-9_-]{12,}/);
});

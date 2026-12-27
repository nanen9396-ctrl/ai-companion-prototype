import assert from "node:assert/strict";
import test from "node:test";

import { validateSupabaseConfig } from "../server/models/supabase.js";

test("validateSupabaseConfig rejects service keys containing non-ASCII text", () => {
  assert.throws(
    () => validateSupabaseConfig("https://example.supabase.co", "sb_secret_valid中but-not-a-key"),
    /SUPABASE_SERVICE_ROLE_KEY 格式无效/,
  );
});

test("validateSupabaseConfig accepts modern server secret keys", () => {
  assert.equal(
    validateSupabaseConfig("https://example.supabase.co", "sb_secret_abcdefghijklmnopqrstuvwxyz0123456789"),
    true,
  );
});

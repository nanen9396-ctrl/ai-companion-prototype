import assert from 'node:assert/strict';
import test from 'node:test';

import { buildMigrationQuery, parseEnv } from './migrate-supabase.mjs';

test('parseEnv reads plain and quoted values while ignoring comments', () => {
  const values = parseEnv(`
    # migration credentials
    SUPABASE_PROJECT_REF=abc123
    SUPABASE_ACCESS_TOKEN="sbp_secret=value"
  `);

  assert.deepEqual(values, {
    SUPABASE_PROJECT_REF: 'abc123',
    SUPABASE_ACCESS_TOKEN: 'sbp_secret=value',
  });
});

test('buildMigrationQuery wraps SQL in a transaction and records the file', () => {
  const query = buildMigrationQuery("001_user's_table.sql", 'create table example (id text);');

  assert.match(query, /^begin;/);
  assert.match(query, /create table example/);
  assert.match(query, /001_user''s_table\.sql/);
  assert.match(query, /commit;$/);
});

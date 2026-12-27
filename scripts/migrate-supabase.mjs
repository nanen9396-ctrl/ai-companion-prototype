import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectDir = resolve(scriptDir, '..');
const privateEnvPath = join(projectDir, '.env.supabase-migrate');

export function parseEnv(text) {
  const result = {};

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const separator = line.indexOf('=');
    if (separator < 1) continue;

    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }

  return result;
}

export function buildMigrationQuery(name, sql) {
  const escapedName = name.replaceAll("'", "''");
  return `begin;
${sql.trim()}

insert into public.app_migrations (name)
values ('${escapedName}')
on conflict (name) do nothing;
commit;`;
}

function readConfig() {
  const fileValues = existsSync(privateEnvPath)
    ? parseEnv(readFileSync(privateEnvPath, 'utf8'))
    : {};

  return {
    projectRef: process.env.SUPABASE_PROJECT_REF || fileValues.SUPABASE_PROJECT_REF,
    accessToken: process.env.SUPABASE_ACCESS_TOKEN || fileValues.SUPABASE_ACCESS_TOKEN,
  };
}

async function runQuery({ projectRef, accessToken }, query) {
  const response = await fetch(`https://api.supabase.com/v1/projects/${encodeURIComponent(projectRef)}/database/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query }),
  });

  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    const detail = typeof data === 'string' ? data : data?.message || data?.error || JSON.stringify(data);
    throw new Error(`Supabase Management API ${response.status}: ${detail || 'unknown error'}`);
  }

  return data;
}

async function main() {
  const config = readConfig();
  if (!config.projectRef || !config.accessToken) {
    throw new Error(
      `Missing Supabase migration authorization. Copy .env.supabase-migrate.example to ${basename(privateEnvPath)} and fill SUPABASE_PROJECT_REF and SUPABASE_ACCESS_TOKEN.`,
    );
  }

  await runQuery(config, `
    create table if not exists public.app_migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    );
  `);

  const appliedRows = await runQuery(config, 'select name from public.app_migrations order by name;');
  const applied = new Set(Array.isArray(appliedRows) ? appliedRows.map((row) => row.name) : []);
  const migrationsDir = join(projectDir, 'migrations');
  const migrationFiles = readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort((left, right) => left.localeCompare(right, 'en'));

  for (const name of migrationFiles) {
    if (applied.has(name)) {
      console.log(`skip ${name}`);
      continue;
    }

    const sql = readFileSync(join(migrationsDir, name), 'utf8');
    await runQuery(config, buildMigrationQuery(name, sql));
    console.log(`applied ${name}`);
  }

  const verification = await runQuery(config, `
    select table_name
    from information_schema.tables
    where table_schema = 'public'
      and table_name in (
        'users', 'user_profiles', 'activation_codes', 'devices',
        'user_states', 'content_reports', 'sessions', 'api_events',
        'moderation_events', 'privacy_jobs', 'content_items',
        'content_exposures', 'payment_orders', 'app_migrations'
      )
    order by table_name;
  `);

  const tables = Array.isArray(verification) ? verification.map((row) => row.table_name) : [];
  console.log(`verified tables: ${tables.join(', ')}`);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

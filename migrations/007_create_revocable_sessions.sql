create table if not exists sessions (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  token_hash text not null unique check (length(token_hash) = 64),
  device_label text not null default '未知设备',
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check (expires_at > created_at)
);

create index if not exists sessions_user_active_idx
  on sessions(user_id, last_used_at desc)
  where revoked_at is null;

create index if not exists sessions_expires_at_idx
  on sessions(expires_at);

alter table sessions enable row level security;

revoke all on table sessions from anon, authenticated;
grant all on table sessions to service_role;

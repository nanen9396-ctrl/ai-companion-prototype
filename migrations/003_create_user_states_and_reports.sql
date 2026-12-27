alter table users add column if not exists tier text not null default 'standard';

create table if not exists user_states (
  user_id text primary key references users(id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists content_reports (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  category text not null,
  detail text not null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create index if not exists content_reports_user_id_idx on content_reports(user_id);

alter table users enable row level security;
alter table user_profiles enable row level security;
alter table devices enable row level security;
alter table user_states enable row level security;
alter table content_reports enable row level security;

-- No browser policies are created. The Vercel backend uses the service-role key.

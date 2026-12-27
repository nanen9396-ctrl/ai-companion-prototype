create table if not exists reminder_jobs (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  task_id text not null,
  title text not null,
  note text not null default '',
  timezone text not null default 'Asia/Shanghai',
  trigger_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'fired', 'acknowledged', 'cancelled')),
  snooze_count smallint not null default 0 check (snooze_count between 0 and 3),
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (idempotency_key)
);

create table if not exists user_notifications (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  reminder_id text references reminder_jobs(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  source_id text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  cancelled_at timestamptz
);

create index if not exists reminder_jobs_user_due_idx
  on reminder_jobs(user_id, status, trigger_at);
create index if not exists reminder_jobs_user_task_idx
  on reminder_jobs(user_id, task_id);
create index if not exists user_notifications_user_created_idx
  on user_notifications(user_id, created_at desc);

alter table reminder_jobs enable row level security;
alter table user_notifications enable row level security;
revoke all on table reminder_jobs, user_notifications from anon, authenticated;
grant select, insert, update, delete on table reminder_jobs, user_notifications to service_role;

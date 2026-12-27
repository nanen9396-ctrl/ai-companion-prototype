create table if not exists api_events (
  id bigint generated always as identity primary key,
  subject_hash text not null default '',
  route text not null,
  provider text not null,
  operation text not null,
  status_code smallint not null check (status_code between 100 and 599),
  duration_ms integer not null default 0 check (duration_ms between 0 and 300000),
  error_category text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists api_events_provider_created_idx
  on api_events(provider, created_at desc);

create table if not exists moderation_events (
  id bigint generated always as identity primary key,
  subject_hash text not null default '',
  direction text not null check (direction in ('input', 'output')),
  category text not null,
  action text not null check (action in ('allow', 'block', 'support')),
  source text not null,
  created_at timestamptz not null default now()
);

create index if not exists moderation_events_created_idx
  on moderation_events(created_at desc);

alter table content_reports
  add column if not exists assigned_to text,
  add column if not exists resolution text,
  add column if not exists resolved_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

create or replace view api_provider_health_hourly
with (security_invoker = true)
as
select
  date_trunc('hour', created_at) as hour,
  provider,
  operation,
  count(*) as request_count,
  count(*) filter (where status_code >= 400) as error_count,
  round(100.0 * count(*) filter (where status_code >= 400) / greatest(count(*), 1), 2) as error_rate_percent,
  percentile_cont(0.95) within group (order by duration_ms) as p95_duration_ms
from api_events
group by 1, 2, 3;

alter table api_events enable row level security;
alter table moderation_events enable row level security;

revoke all on table api_events, moderation_events from anon, authenticated;
revoke all on api_provider_health_hourly from anon, authenticated;
grant all on table api_events, moderation_events to service_role;
grant select on api_provider_health_hourly to service_role;

create table if not exists product_events (
  id bigint generated always as identity primary key,
  event_key text not null unique,
  subject_hash text not null,
  event_name text not null check (event_name in ('first_chat_complete', 'return_day', 'content_shown', 'content_completed')),
  content_id text not null default '',
  scene text not null default '',
  occurred_on date not null default current_date,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists product_events_day_name_idx
  on product_events(occurred_on desc, event_name);

create index if not exists product_events_subject_content_idx
  on product_events(subject_hash, content_id, occurred_on desc)
  where event_name = 'content_shown';

create or replace view product_metrics_daily
with (security_invoker = true)
as
with days as (
  select distinct occurred_on as day from product_events
),
first_chat as (
  select occurred_on as day, count(distinct subject_hash) as users
  from product_events
  where event_name = 'first_chat_complete'
  group by occurred_on
),
return_events as (
  select
    occurred_on,
    subject_hash,
    min(occurred_on) over (partition by subject_hash) as first_active_day
  from product_events
  where event_name = 'return_day'
),
return_daily as (
  select
    occurred_on as day,
    count(distinct subject_hash) as active_users,
    count(distinct subject_hash) filter (where occurred_on > first_active_day) as returning_users
  from return_events
  group by occurred_on
),
content_daily as (
  select
    occurred_on as day,
    count(*) filter (where event_name = 'content_shown') as shown_count,
    count(*) filter (where event_name = 'content_completed') as completed_count
  from product_events
  where event_name in ('content_shown', 'content_completed')
  group by occurred_on
),
ordered_shown as (
  select
    occurred_on,
    lag(occurred_on) over (
      partition by subject_hash, content_id
      order by occurred_on, created_at
    ) as previous_shown_on
  from product_events
  where event_name = 'content_shown'
),
repeat_daily as (
  select
    occurred_on as day,
    count(*) filter (
      where previous_shown_on is not null
        and previous_shown_on >= occurred_on - 30
    ) as repeated_count
  from ordered_shown
  group by occurred_on
)
select
  days.day,
  coalesce(first_chat.users, 0) as first_chat_users,
  coalesce(return_daily.active_users, 0) as active_users,
  coalesce(return_daily.returning_users, 0) as returning_users,
  round(100.0 * coalesce(return_daily.returning_users, 0) / greatest(coalesce(return_daily.active_users, 0), 1), 2) as return_rate_percent,
  coalesce(content_daily.shown_count, 0) as content_shown,
  coalesce(content_daily.completed_count, 0) as content_completed,
  round(100.0 * coalesce(content_daily.completed_count, 0) / greatest(coalesce(content_daily.shown_count, 0), 1), 2) as content_completion_rate_percent,
  coalesce(repeat_daily.repeated_count, 0) as repeated_impressions,
  round(100.0 * coalesce(repeat_daily.repeated_count, 0) / greatest(coalesce(content_daily.shown_count, 0), 1), 2) as repeat_rate_percent
from days
left join first_chat on first_chat.day = days.day
left join return_daily on return_daily.day = days.day
left join content_daily on content_daily.day = days.day
left join repeat_daily on repeat_daily.day = days.day
order by days.day desc;

alter table product_events enable row level security;

revoke all on table product_events from anon, authenticated;
revoke all on product_metrics_daily from anon, authenticated;
grant select, insert on table product_events to service_role;
grant select on product_metrics_daily to service_role;

create table if not exists api_usage_counters (
  subject_hash text not null,
  scope text not null,
  bucket_start timestamptz not null,
  count integer not null default 0 check (count >= 0),
  updated_at timestamptz not null default now(),
  primary key (subject_hash, scope, bucket_start)
);

create index if not exists api_usage_counters_bucket_start_idx
  on api_usage_counters(bucket_start);

alter table api_usage_counters enable row level security;

create or replace function consume_api_usage(
  p_subject_hash text,
  p_scope text,
  p_limit integer,
  p_window_seconds integer
)
returns table (allowed boolean, remaining integer, retry_after integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_bucket_start timestamptz;
  v_count integer;
begin
  if p_limit < 1 or p_window_seconds < 0 then
    raise exception 'invalid usage limit';
  end if;

  if p_window_seconds = 0 then
    v_bucket_start := '1970-01-01 00:00:00+00'::timestamptz;
  else
    v_bucket_start := to_timestamp(
      floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds
    );
  end if;

  insert into api_usage_counters (subject_hash, scope, bucket_start, count, updated_at)
  values (p_subject_hash, p_scope, v_bucket_start, 1, v_now)
  on conflict (subject_hash, scope, bucket_start)
  do update set
    count = api_usage_counters.count + 1,
    updated_at = excluded.updated_at
  returning count into v_count;

  return query select
    v_count <= p_limit,
    greatest(p_limit - v_count, 0),
    case
      when p_window_seconds = 0 or v_count <= p_limit then 0
      else greatest(
        ceil(extract(epoch from (v_bucket_start + make_interval(secs => p_window_seconds) - v_now)))::integer,
        1
      )
    end;
end;
$$;

revoke all on function consume_api_usage(text, text, integer, integer) from public, anon, authenticated;
grant execute on function consume_api_usage(text, text, integer, integer) to service_role;

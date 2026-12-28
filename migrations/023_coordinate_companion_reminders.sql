-- A clear and a schedule insertion for the same account use one DB lock.
-- FKs prevent a previously fetched job from inserting a notice after clear.
create or replace function public.clear_companion_records(p_user_id text, p_generation text)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('companion:' || p_user_id, 0));
  insert into user_states(user_id, state, updated_at)
    values(p_user_id, jsonb_build_object('_generation', p_generation, '_cleared', true), now())
    on conflict (user_id) do update set state = excluded.state, updated_at = excluded.updated_at;
  delete from user_notifications where user_id = p_user_id;
  delete from reminder_jobs where user_id = p_user_id;
end;
$$;

create or replace function public.schedule_companion_reminder(p_job jsonb, p_generation text)
returns setof public.reminder_jobs
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_user text := p_job->>'user_id';
  v_generation text;
begin
  perform pg_advisory_xact_lock(hashtextextended('companion:' || v_user, 0));
  select state->>'_generation' into v_generation from user_states where user_id = v_user;
  if v_generation is distinct from p_generation then return; end if;
  return query
  insert into reminder_jobs(id, user_id, task_id, title, note, timezone, trigger_at, status, snooze_count, idempotency_key)
  values (p_job->>'id', v_user, p_job->>'task_id', p_job->>'title', p_job->>'note', p_job->>'timezone',
          (p_job->>'trigger_at')::timestamptz, 'pending', 0, p_job->>'idempotency_key')
  on conflict (id) do update set title = excluded.title, note = excluded.note, timezone = excluded.timezone,
    trigger_at = excluded.trigger_at, idempotency_key = excluded.idempotency_key, updated_at = now(),
    status = case when reminder_jobs.trigger_at = excluded.trigger_at and reminder_jobs.status <> 'cancelled'
                  then reminder_jobs.status else 'pending' end,
    snooze_count = case when reminder_jobs.trigger_at = excluded.trigger_at then reminder_jobs.snooze_count else 0 end
  returning reminder_jobs.*;
end;
$$;

revoke all on function public.clear_companion_records(text, text) from public, anon, authenticated;
revoke all on function public.schedule_companion_reminder(jsonb, text) from public, anon, authenticated;
grant execute on function public.clear_companion_records(text, text) to service_role;
grant execute on function public.schedule_companion_reminder(jsonb, text) to service_role;

-- Claim and publish together. Also repair previously fired jobs missing a notice.
create or replace function public.deliver_companion_reminders(p_user_id text, p_before timestamptz)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  delivered integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('companion:' || p_user_id, 0));
  with claimed as (
    update reminder_jobs j set status = 'fired', updated_at = now()
    where j.user_id = p_user_id and j.trigger_at <= p_before
      and (j.status = 'pending' or (j.status = 'fired' and not exists (
        select 1 from user_notifications n where n.reminder_id = j.id
          and n.user_id = j.user_id and (n.cancelled_at is null or n.created_at >= j.updated_at)
      )))
    returning j.*
  )
  insert into user_notifications(id, user_id, reminder_id, type, title, body, source_id, metadata)
  select 'notice_' || id, user_id, id, 'schedule_reminder', '今日安排提醒',
    title || ' · ' || to_char(trigger_at at time zone
      coalesce((select name from pg_timezone_names where name = claimed.timezone), 'Asia/Shanghai'), 'HH24:MI'), task_id,
    jsonb_build_object('taskId', task_id, 'title', title, 'note', note, 'triggerAt', trigger_at)
  from claimed
  on conflict (id) do update set body = excluded.body, metadata = excluded.metadata,
    created_at = now(), read_at = null, cancelled_at = null;
  get diagnostics delivered = row_count;
  return delivered;
end;
$$;

revoke all on function public.deliver_companion_reminders(text, timestamptz) from public, anon, authenticated;
grant execute on function public.deliver_companion_reminders(text, timestamptz) to service_role;

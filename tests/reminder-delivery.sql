-- Run in an isolated fixture database after migrations 016, 018 and 023.
begin;
insert into users(id) values ('fixture-delivery');
do $$
declare
  job jsonb := '{"id":"fixture-job","user_id":"fixture-delivery","task_id":"t","title":"Test","note":"","timezone":"UTC","trigger_at":"2026-01-01T00:00:00Z","idempotency_key":"fixture-key"}';
  cutoff timestamptz := '2026-02-01';
begin
  perform schedule_companion_reminder(job, null);
  alter table user_notifications add constraint fixture_failure check (user_id <> 'fixture-delivery');
  begin
    perform deliver_companion_reminders('fixture-delivery', cutoff);
    raise exception 'expected notification failure';
  exception when check_violation then
    if (select status from reminder_jobs where id = 'fixture-job') <> 'pending' then
      raise exception 'delivery did not roll back';
    end if;
  end;
  alter table user_notifications drop constraint fixture_failure;
  if deliver_companion_reminders('fixture-delivery', cutoff) <> 1 then raise exception 'retry failed'; end if;
  if deliver_companion_reminders('fixture-delivery', cutoff) <> 0 then raise exception 'duplicate'; end if;
  if (select body from user_notifications where reminder_id = 'fixture-job') is distinct from 'Test · 00:00' then
    raise exception 'wrong reminder timezone';
  end if;
  delete from user_notifications where user_id = 'fixture-delivery';
  if deliver_companion_reminders('fixture-delivery', cutoff) <> 1 then raise exception 'repair failed'; end if;
  perform clear_companion_records('fixture-delivery', 'fresh');
  perform schedule_companion_reminder(job, null);
  perform deliver_companion_reminders('fixture-delivery', cutoff);
  if exists(select from reminder_jobs where user_id = 'fixture-delivery')
    or exists(select from user_notifications where user_id = 'fixture-delivery') then
    raise exception 'cleared reminder recreated';
  end if;
end;
$$;
rollback;

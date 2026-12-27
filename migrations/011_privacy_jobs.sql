create table if not exists privacy_jobs (
  id text primary key,
  user_id text references users(id) on delete set null,
  subject_hash text not null,
  job_type text not null check (job_type in ('export', 'delete')),
  status text not null check (status in ('pending', 'completed', 'failed')),
  error_category text not null default '',
  requested_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists privacy_jobs_user_requested_idx
  on privacy_jobs(user_id, requested_at desc);

alter table privacy_jobs enable row level security;
revoke all on table privacy_jobs from anon, authenticated;
grant all on table privacy_jobs to service_role;

create or replace function delete_user_account(
  p_user_id text,
  p_job_id text,
  p_subject_hash text
)
returns table (id text, status text, completed_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_completed_at timestamptz := clock_timestamp();
begin
  if not exists (select 1 from users where users.id = p_user_id) then
    return;
  end if;

  insert into privacy_jobs (id, user_id, subject_hash, job_type, status)
  values (p_job_id, p_user_id, p_subject_hash, 'delete', 'pending');

  delete from users where users.id = p_user_id;

  update privacy_jobs
  set status = 'completed', completed_at = v_completed_at
  where privacy_jobs.id = p_job_id;

  return query
  select privacy_jobs.id, privacy_jobs.status, privacy_jobs.completed_at
  from privacy_jobs
  where privacy_jobs.id = p_job_id;
end;
$$;

revoke all on function delete_user_account(text, text, text) from public, anon, authenticated;
grant execute on function delete_user_account(text, text, text) to service_role;

-- Opaque turn key, expiry, one retry balance and a completion receipt.
-- User text, replies, account identifiers and device details are never persisted here.
create table if not exists public.chat_turns (
  turn_key text primary key,
  retry_usage jsonb,
  completed jsonb,
  expires_at timestamptz not null
);
-- A staging database may already have the draft 024. Its undated client IDs
-- cannot safely be replayed after cleanup. Retire that RPC and expire draft rows.
drop function if exists public.claim_chat_turn(text);
alter table public.chat_turns add column if not exists completed jsonb;
alter table public.chat_turns add column if not exists expires_at timestamptz;
update public.chat_turns set expires_at = statement_timestamp() where expires_at is null;
alter table public.chat_turns alter column expires_at set not null;
create index if not exists chat_turns_expires_at on public.chat_turns (expires_at);
alter table public.chat_turns enable row level security;
revoke all on public.chat_turns from public, anon, authenticated;
grant select, insert, update, delete on public.chat_turns to service_role;
drop policy if exists service_turns on public.chat_turns;
create policy service_turns on public.chat_turns to service_role using (true) with check (true);

-- Also callable by a database scheduler to remove expired receipts on idle days.
create or replace function public.purge_expired_chat_turns()
returns void language sql security invoker set search_path = public, pg_temp as $$
  delete from chat_turns where expires_at <= statement_timestamp();
$$;
revoke all on function public.purge_expired_chat_turns() from public, anon, authenticated;
grant execute on function public.purge_expired_chat_turns() to service_role;

create or replace function public.claim_chat_turn(p_key text, p_expires_at timestamptz)
returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  balance jsonb;
  receipt jsonb;
begin
  perform purge_expired_chat_turns();
  if p_expires_at is null or p_expires_at <= clock_timestamp()
     or p_expires_at > clock_timestamp() + interval '17 minutes' then
    return '{"expired":true}'::jsonb;
  end if;
  insert into chat_turns(turn_key, expires_at) values(p_key, p_expires_at) on conflict do nothing;
  if found then return '{"fresh":true}'::jsonb; end if;

  select retry_usage, completed into balance, receipt from chat_turns
    where turn_key = p_key and expires_at > clock_timestamp() for update;
  if receipt is not null then return jsonb_build_object('completed', receipt); end if;
  if balance is null then return '{"duplicate":true}'::jsonb; end if;
  update chat_turns set retry_usage = null where turn_key = p_key;
  return jsonb_build_object('usage', balance);
end;
$$;
revoke all on function public.claim_chat_turn(text, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_chat_turn(text, timestamptz) to service_role;

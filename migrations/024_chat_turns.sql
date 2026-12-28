-- Only opaque turn keys and quota balances. No user messages or replies.
create table if not exists public.chat_turns (
  turn_key text primary key,
  retry_usage jsonb,
  created_at timestamptz not null default now()
);
alter table public.chat_turns enable row level security;
revoke all on public.chat_turns from public, anon, authenticated;
grant select, insert, update, delete on public.chat_turns to service_role;
drop policy if exists service_turns on public.chat_turns;
create policy service_turns on public.chat_turns to service_role using (true) with check (true);

create or replace function public.claim_chat_turn(p_key text)
returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  balance jsonb;
begin
  insert into chat_turns(turn_key) values(p_key) on conflict do nothing;
  if found then return '{"fresh":true}'::jsonb; end if;
  select retry_usage into balance from chat_turns where turn_key=p_key for update;
  if balance is null then return '{"duplicate":true}'::jsonb; end if;
  update chat_turns set retry_usage=null where turn_key=p_key;
  return jsonb_build_object('usage',balance);
end;
$$;
revoke all on function public.claim_chat_turn(text) from public, anon, authenticated;
grant execute on function public.claim_chat_turn(text) to service_role;

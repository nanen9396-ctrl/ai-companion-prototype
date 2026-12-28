-- Isolated fixture for migration 024, run as the fixture database owner.
set role service_role;
do $$
declare
  expiry timestamptz := now() + interval '5 minutes';
begin
  if claim_chat_turn('test-turn', expiry) <> '{"fresh":true}' then raise exception 'first claim'; end if;
  if claim_chat_turn('test-turn', expiry) <> '{"duplicate":true}' then raise exception 'duplicate claim'; end if;

  update chat_turns set retry_usage = '{"anonymousRemaining":9}' where turn_key = 'test-turn';
  if claim_chat_turn('test-turn', expiry) <> '{"usage":{"anonymousRemaining":9}}' then raise exception 'retry balance'; end if;
  if claim_chat_turn('test-turn', expiry) <> '{"duplicate":true}' then raise exception 'single retry'; end if;

  update chat_turns set completed = '{"anonymousRemaining":9,"deviceOutcome":"updated"}' where turn_key = 'test-turn';
  if claim_chat_turn('test-turn', expiry) <> '{"completed":{"anonymousRemaining":9,"deviceOutcome":"updated"}}' then
    raise exception 'completed receipt';
  end if;

  update chat_turns set expires_at = now() - interval '1 second' where turn_key = 'test-turn';
  perform purge_expired_chat_turns();
  if exists(select 1 from chat_turns where turn_key = 'test-turn') then raise exception 'expired row remains'; end if;
  if claim_chat_turn('test-turn', now() - interval '1 second') <> '{"expired":true}' then raise exception 'expired key revived'; end if;
end;
$$;
reset role;
do $$
begin
  if has_function_privilege('anon', 'public.claim_chat_turn(text,timestamptz)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.purge_expired_chat_turns()', 'EXECUTE')
    or has_table_privilege('authenticated', 'public.chat_turns', 'SELECT') then
    raise exception 'chat turn access is not isolated';
  end if;
end;
$$;

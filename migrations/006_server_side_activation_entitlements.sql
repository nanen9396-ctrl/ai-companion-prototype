alter table activation_codes
  add column if not exists tier text not null default 'standard',
  add column if not exists status text not null default 'active',
  add column if not exists expires_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'activation_codes_tier_check'
  ) then
    alter table activation_codes
      add constraint activation_codes_tier_check check (tier in ('standard', 'premium'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'activation_codes_status_check'
  ) then
    alter table activation_codes
      add constraint activation_codes_status_check check (status in ('active', 'revoked'));
  end if;
end;
$$;

create or replace function redeem_activation_code(p_code text, p_user_id text)
returns setof users
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_code activation_codes%rowtype;
  v_user_id text;
begin
  select * into v_code
  from activation_codes
  where code = upper(trim(p_code))
  for update;

  if not found
    or v_code.status <> 'active'
    or (v_code.expires_at is not null and v_code.expires_at <= now()) then
    return;
  end if;

  if v_code.assigned_user_id is not null then
    return query select * from users where id = v_code.assigned_user_id;
    return;
  end if;

  -- A deleted account does not make a one-to-one activation code reusable.
  if v_code.used_at is not null then
    return;
  end if;

  select id into v_user_id
  from users
  where activation_code = v_code.code;

  if v_user_id is null then
    v_user_id := p_user_id;
    insert into users (id, activation_code, tier)
    values (v_user_id, v_code.code, v_code.tier);
  end if;

  update activation_codes
  set assigned_user_id = v_user_id,
      used_at = now(),
      updated_at = now()
  where code = v_code.code;

  return query select * from users where id = v_user_id;
end;
$$;

revoke all on function redeem_activation_code(text, text) from public, anon, authenticated;
grant execute on function redeem_activation_code(text, text) to service_role;

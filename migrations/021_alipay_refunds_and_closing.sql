alter table users
  add column if not exists status text not null default 'active';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'users_status_check'
  ) then
    alter table users
      add constraint users_status_check check (status in ('active', 'revoked'));
  end if;
end;
$$;

alter table payment_orders
  add column if not exists refund_request_no text,
  add column if not exists refunded_at timestamptz,
  add column if not exists closed_at timestamptz;

create unique index if not exists payment_orders_refund_request_idx
  on payment_orders(refund_request_no)
  where refund_request_no is not null;

create or replace function refund_alipay_order(
  p_order_id text,
  p_refund_request_no text,
  p_amount_cents integer
)
returns table(order_id text, order_status text, refund_request_no text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order payment_orders%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  select * into v_order
  from payment_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'payment order not found';
  end if;

  if v_order.status = 'refunded' then
    return query select v_order.id, v_order.status, v_order.refund_request_no;
    return;
  end if;

  if v_order.status not in ('paid', 'fulfilled') then
    raise exception 'payment order cannot be refunded from status %', v_order.status;
  end if;

  if p_amount_cents <> v_order.amount_cents or p_amount_cents <> 500 then
    raise exception 'refund amount mismatch';
  end if;

  update sessions
  set revoked_at = coalesce(revoked_at, v_now)
  where user_id in (
    select id from users where activation_code = v_order.activation_code
  );

  update users
  set status = 'revoked',
      updated_at = v_now
  where activation_code = v_order.activation_code;

  update activation_codes
  set status = 'revoked',
      updated_at = v_now
  where code = v_order.activation_code;

  update payment_orders
  set status = 'refunded',
      refund_request_no = p_refund_request_no,
      refunded_at = v_now,
      updated_at = v_now
  where id = p_order_id
  returning * into v_order;

  return query select v_order.id, v_order.status, v_order.refund_request_no;
end;
$$;

create or replace function close_alipay_order(p_order_id text)
returns table(order_id text, order_status text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order payment_orders%rowtype;
begin
  select * into v_order
  from payment_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'payment order not found';
  end if;

  if v_order.status = 'closed' then
    return query select v_order.id, v_order.status;
    return;
  end if;

  if v_order.status <> 'pending' then
    raise exception 'payment order cannot be closed from status %', v_order.status;
  end if;

  update payment_orders
  set status = 'closed',
      closed_at = clock_timestamp(),
      updated_at = clock_timestamp()
  where id = p_order_id
  returning * into v_order;

  return query select v_order.id, v_order.status;
end;
$$;

revoke all on function refund_alipay_order(text, text, integer) from public, anon, authenticated;
revoke all on function close_alipay_order(text) from public, anon, authenticated;
grant execute on function refund_alipay_order(text, text, integer) to service_role;
grant execute on function close_alipay_order(text) to service_role;

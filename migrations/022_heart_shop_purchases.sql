alter table payment_orders
  drop constraint if exists payment_orders_product_id_check,
  drop constraint if exists payment_orders_amount_cents_check;

alter table payment_orders
  add column if not exists user_id text references users(id) on delete set null;

alter table payment_orders
  add constraint payment_orders_product_id_format_check
    check (product_id = 'lifetime_activation' or product_id like 'heart_shop__%'),
  add constraint payment_orders_amount_range_check
    check (amount_cents between 100 and 100000);

create table if not exists user_shop_items (
  user_id text not null references users(id) on delete cascade,
  item_id text not null,
  order_id text not null unique references payment_orders(id),
  purchased_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

create unique index if not exists payment_orders_one_live_product_idx
  on payment_orders(user_id, product_id)
  where user_id is not null and status in ('pending', 'paid', 'fulfilled');

alter table user_shop_items enable row level security;
revoke all on table user_shop_items from anon, authenticated;
grant all on table user_shop_items to service_role;

drop function if exists fulfill_alipay_order(text, text, integer, text);

create function fulfill_alipay_order(
  p_order_id text,
  p_provider_trade_no text,
  p_amount_cents integer,
  p_activation_code text
)
returns table(
  order_id text,
  order_status text,
  issued_activation_code text,
  fulfilled_product_id text,
  fulfilled_user_id text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order payment_orders%rowtype;
  v_activation_code text;
  v_item_id text;
begin
  select * into v_order
  from payment_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'payment order not found';
  end if;

  if p_amount_cents <> v_order.amount_cents then
    raise exception 'payment amount mismatch';
  end if;

  if v_order.status = 'fulfilled' then
    return query
      select v_order.id, v_order.status, v_order.activation_code, v_order.product_id, v_order.user_id;
    return;
  end if;

  if v_order.status not in ('pending', 'paid') then
    raise exception 'payment order cannot be fulfilled from status %', v_order.status;
  end if;

  if v_order.product_id = 'lifetime_activation' then
    if v_order.amount_cents <> 500 then
      raise exception 'activation payment amount mismatch';
    end if;
    v_activation_code := upper(trim(p_activation_code));
    insert into activation_codes (code, tier, status)
    values (v_activation_code, 'standard', 'active');
  elsif v_order.product_id like 'heart_shop__%' then
    if v_order.user_id is null then
      raise exception 'shop order requires user';
    end if;
    v_item_id := substring(v_order.product_id from 13);
    if length(v_item_id) = 0 then
      raise exception 'shop item id is invalid';
    end if;
  else
    raise exception 'unsupported payment product';
  end if;

  update payment_orders
  set status = 'fulfilled',
      provider_trade_no = p_provider_trade_no,
      activation_code = v_activation_code,
      paid_at = coalesce(paid_at, now()),
      fulfilled_at = now(),
      updated_at = now()
  where id = p_order_id
  returning * into v_order;

  if v_item_id is not null then
    insert into user_shop_items (user_id, item_id, order_id)
    values (v_order.user_id, v_item_id, v_order.id);
  end if;

  return query
    select v_order.id, v_order.status, v_order.activation_code, v_order.product_id, v_order.user_id;
end;
$$;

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

  if p_amount_cents <> v_order.amount_cents then
    raise exception 'refund amount mismatch';
  end if;

  if v_order.product_id = 'lifetime_activation' then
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
  else
    delete from user_shop_items where order_id = v_order.id;
  end if;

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

revoke all on function fulfill_alipay_order(text, text, integer, text) from public, anon, authenticated;
revoke all on function refund_alipay_order(text, text, integer) from public, anon, authenticated;
grant execute on function fulfill_alipay_order(text, text, integer, text) to service_role;
grant execute on function refund_alipay_order(text, text, integer) to service_role;

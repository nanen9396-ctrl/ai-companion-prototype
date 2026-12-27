create table if not exists payment_orders (
  id text primary key,
  provider text not null default 'alipay' check (provider = 'alipay'),
  product_id text not null default 'lifetime_activation' check (product_id = 'lifetime_activation'),
  amount_cents integer not null check (amount_cents = 500),
  status text not null default 'pending' check (status in ('pending', 'paid', 'fulfilled', 'closed', 'refunded')),
  checkout_token_hash text not null unique check (length(checkout_token_hash) = 64),
  provider_trade_no text unique,
  activation_code text references activation_codes(code),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at timestamptz,
  fulfilled_at timestamptz
);

create index if not exists payment_orders_status_created_idx
  on payment_orders(status, created_at desc);

alter table payment_orders enable row level security;

revoke all on table payment_orders from anon, authenticated;
grant all on table payment_orders to service_role;

create or replace function fulfill_alipay_order(
  p_order_id text,
  p_provider_trade_no text,
  p_amount_cents integer,
  p_activation_code text
)
returns table(order_id text, order_status text, issued_activation_code text)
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

  if p_amount_cents <> v_order.amount_cents or p_amount_cents <> 500 then
    raise exception 'payment amount mismatch';
  end if;

  if v_order.status = 'fulfilled' then
    return query
      select v_order.id, v_order.status, v_order.activation_code;
    return;
  end if;

  if v_order.status not in ('pending', 'paid') then
    raise exception 'payment order cannot be fulfilled from status %', v_order.status;
  end if;

  insert into activation_codes (code, tier, status)
  values (upper(trim(p_activation_code)), 'standard', 'active');

  update payment_orders
  set status = 'fulfilled',
      provider_trade_no = p_provider_trade_no,
      activation_code = upper(trim(p_activation_code)),
      paid_at = coalesce(paid_at, now()),
      fulfilled_at = now(),
      updated_at = now()
  where id = p_order_id
  returning * into v_order;

  return query
    select v_order.id, v_order.status, v_order.activation_code;
end;
$$;

revoke all on function fulfill_alipay_order(text, text, integer, text) from public, anon, authenticated;
grant execute on function fulfill_alipay_order(text, text, integer, text) to service_role;

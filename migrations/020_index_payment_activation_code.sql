create index if not exists payment_orders_activation_code_idx
  on payment_orders(activation_code)
  where activation_code is not null;

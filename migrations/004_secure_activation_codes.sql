alter table activation_codes enable row level security;

create index if not exists activation_codes_assigned_user_id_idx
  on activation_codes(assigned_user_id);

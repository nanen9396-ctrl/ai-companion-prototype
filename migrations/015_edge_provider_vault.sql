create extension if not exists supabase_vault with schema vault;

create or replace function upsert_provider_secret(p_name text, p_value text)
returns void
language plpgsql
security definer
set search_path = public, vault
as $$
declare
  secret_id uuid;
begin
  if p_name not in ('DEEPSEEK_API_KEY', 'DEEPSEEK_MODEL', 'QWEATHER_API_KEY', 'QWEATHER_API_HOST') then
    raise exception 'provider secret name is not allowed';
  end if;
  if coalesce(length(p_value), 0) = 0 then
    raise exception 'provider secret value is empty';
  end if;

  select id into secret_id from vault.secrets where name = p_name limit 1;
  if secret_id is null then
    perform vault.create_secret(p_value, p_name, 'AI companion provider credential');
  else
    perform vault.update_secret(secret_id, p_value, p_name, 'AI companion provider credential');
  end if;
end;
$$;

create or replace function get_provider_secrets()
returns jsonb
language sql
stable
security definer
set search_path = public, vault
as $$
  select coalesce(jsonb_object_agg(name, decrypted_secret), '{}'::jsonb)
  from vault.decrypted_secrets
  where name in ('DEEPSEEK_API_KEY', 'DEEPSEEK_MODEL', 'QWEATHER_API_KEY', 'QWEATHER_API_HOST');
$$;

revoke all on function upsert_provider_secret(text, text) from public, anon, authenticated;
revoke all on function get_provider_secrets() from public, anon, authenticated;
grant execute on function upsert_provider_secret(text, text) to service_role;
grant execute on function get_provider_secrets() to service_role;

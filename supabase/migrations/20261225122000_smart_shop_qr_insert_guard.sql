-- Enforce Free/public defaults at insert time; client-supplied privilege fields are never trusted.
create or replace function private.guard_shop_profile_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is not null and not private.is_owner() then
    new.owner_id := auth.uid();
    new.plan_code := 'free';
    new.status := 'active';
    new.is_published := true;
  end if;
  return new;
end;
$function$;

revoke all on function private.guard_shop_profile_insert() from public, anon, authenticated;
grant execute on function private.guard_shop_profile_insert() to authenticated, service_role;

drop trigger if exists shop_profiles_guard_insert on public.shop_profiles;
create trigger shop_profiles_guard_insert
before insert on public.shop_profiles
for each row execute function private.guard_shop_profile_insert();

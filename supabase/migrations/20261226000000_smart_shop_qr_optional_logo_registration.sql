alter table public.shop_profiles alter column logo_path drop not null;

create or replace function private.enforce_shop_profile_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and not private.is_owner() then
      new.owner_id := auth.uid();
      new.plan_code := 'free';
      new.status := 'active';
      new.is_published := true;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if auth.uid() is not null and not private.is_owner() and (
      new.owner_id is distinct from old.owner_id
      or new.plan_code is distinct from old.plan_code
      or new.status is distinct from old.status
      or new.is_published is distinct from old.is_published
    ) then
      raise exception 'Only an administrator can change protected shop fields' using errcode = '42501';
    end if;
    return new;
  end if;

  return new;
end;
$function$;

revoke all on function private.enforce_shop_profile_identity() from public, anon, authenticated;
grant execute on function private.enforce_shop_profile_identity() to authenticated, service_role;

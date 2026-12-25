-- Align legacy insert guards with the paid-only Smart Shop waitlist.
-- These legacy BEFORE INSERT triggers execute after enforce_shop_payment_gate alphabetically.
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
    new.plan_expires_at := null;
    new.status := 'pending_payment';
    new.is_published := false;
    new.service_addon_expires_at := null;
  end if;
  return new;
end;
$function$;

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
      new.plan_expires_at := null;
      new.status := 'pending_payment';
      new.is_published := false;
      new.service_addon_expires_at := null;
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

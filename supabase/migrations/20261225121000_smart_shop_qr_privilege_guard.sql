-- Prevent shop owners from self-upgrading, un-suspending, or deleting their profiles.
-- Paid plan changes and moderation status changes must be performed by trusted server/admin workflows.

drop policy if exists shop_profiles_owner_delete on public.shop_profiles;

create or replace function private.guard_shop_profile_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is not null and not private.is_owner() then
    if new.plan_code is distinct from old.plan_code
       or new.status is distinct from old.status
       or new.is_published is distinct from old.is_published then
      raise exception 'Plan and publication status changes require administrator approval'
        using errcode = '42501';
    end if;
    if new.owner_id is distinct from old.owner_id then
      raise exception 'Shop ownership cannot be transferred from the customer portal'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;

revoke all on function private.guard_shop_profile_privileged_fields() from public, anon, authenticated;
grant execute on function private.guard_shop_profile_privileged_fields() to authenticated, service_role;

drop trigger if exists shop_profiles_guard_privileged_fields on public.shop_profiles;
create trigger shop_profiles_guard_privileged_fields
before update on public.shop_profiles
for each row execute function private.guard_shop_profile_privileged_fields();


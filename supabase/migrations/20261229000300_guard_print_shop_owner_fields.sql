-- Shop owners may edit presentation/rates only. Billing, identity and activation
-- fields are controlled by service-role admin and verified payment functions.
create or replace function public.guard_print_shop_owner_fields()
returns trigger
language plpgsql
set search_path=public,pg_temp
as $$
begin
  if auth.uid() is not null and auth.uid()=old.owner_id then
    if new.owner_id is distinct from old.owner_id
      or new.slug is distinct from old.slug
      or new.plan_tier is distinct from old.plan_tier
      or new.subscription_status is distinct from old.subscription_status
      or new.subscription_ends_at is distinct from old.subscription_ends_at
      or new.is_active is distinct from old.is_active
      or new.created_at is distinct from old.created_at then
      raise exception 'Shop owner cannot modify protected billing or identity fields'
        using errcode='42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists print_shop_owner_fields_guard on public.print_shops;
create trigger print_shop_owner_fields_guard
before update on public.print_shops
for each row execute function public.guard_print_shop_owner_fields();

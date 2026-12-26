-- Permanently remove one Smart Shop QR account and all shop-scoped records.
-- The owner's auth.users account and unrelated BABA'S services remain untouched.

create or replace function public.admin_delete_shop_permanently(
  p_shop_id uuid,
  p_confirm_shop_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_shop public.shop_profiles%rowtype;
begin
  if auth.uid() is null or not private.is_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;

  if p_shop_id is null or p_confirm_shop_name is null or pg_catalog.length(p_confirm_shop_name) = 0 then
    raise exception 'Shop ID and exact shop-name confirmation are required' using errcode = '22023';
  end if;

  select *
    into v_shop
    from public.shop_profiles
   where id = p_shop_id
   for update;

  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;

  if v_shop.shop_name is distinct from p_confirm_shop_name then
    raise exception 'Shop name confirmation did not match' using errcode = '22023';
  end if;

  -- These tables are intentionally not FK-cascaded so remove their shop-scoped rows explicitly.
  delete from public.shop_profile_revisions where shop_id = p_shop_id;
  delete from public.shop_audit_logs where shop_id = p_shop_id;

  -- FK cascades remove subscriptions, payment orders, service requests,
  -- service subscriptions and scan analytics in the same transaction.
  delete from public.shop_profiles where id = p_shop_id;

  return pg_catalog.jsonb_build_object(
    'deleted', true,
    'shop_id', p_shop_id,
    'shop_name', v_shop.shop_name,
    'logo_path', v_shop.logo_path
  );
end;
$function$;

revoke all on function public.admin_delete_shop_permanently(uuid, text) from public, anon;
grant execute on function public.admin_delete_shop_permanently(uuid, text) to authenticated;

-- Permit only database-verified owners to remove shop logo objects after the
-- protected deletion RPC succeeds. Customer users retain their own-folder policy.
drop policy if exists shop_logo_admin_delete on storage.objects;
create policy shop_logo_admin_delete
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'shop-logos' and (select private.is_owner()));

-- Harden signed-upload authorization: storage policy evaluation must not depend on anon
-- visibility of the private print_shops table.
create or replace function public.can_accept_print_shop_upload(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path=public,pg_temp
as $$
  select exists (
    select 1 from public.print_shops s
    where s.id=p_shop_id
      and s.is_active
      and s.subscription_status in ('active','trial')
      and (s.subscription_ends_at is null or s.subscription_ends_at > now())
  );
$$;
revoke all on function public.can_accept_print_shop_upload(uuid) from public,authenticated;
grant execute on function public.can_accept_print_shop_upload(uuid) to anon,authenticated;
drop policy if exists print_files_customer_upload_active_shop on storage.objects;
create policy print_files_customer_upload_active_shop
on storage.objects for insert to anon,authenticated
with check (
  bucket_id='print-files'
  and public.can_accept_print_shop_upload(
    case when split_part(name,'/',1) ~* '^[0-9a-f-]{36}$'
      then split_part(name,'/',1)::uuid else null end
  )
);

-- Enforce the approved one-shop-per-account and mandatory-logo rules at database level.
-- This migration is for review only; it is not applied to the live database.

create unique index if not exists shop_profiles_one_shop_per_owner_uidx
  on public.shop_profiles (owner_id);

alter table public.shop_profiles
  alter column logo_path set not null;

drop policy if exists shop_profiles_owner_delete on public.shop_profiles;

create or replace function private.enforce_shop_profile_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    if new.logo_path is null or length(trim(new.logo_path)) = 0 then
      raise exception 'A shop logo is required' using errcode = '23514';
    end if;
    if auth.uid() is not null and not private.is_owner() then
      new.owner_id := auth.uid();
      new.plan_code := 'free';
      new.status := 'active';
      new.is_published := true;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.logo_path is null or length(trim(new.logo_path)) = 0 then
      raise exception 'A shop logo is required' using errcode = '23514';
    end if;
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

drop trigger if exists shop_profiles_identity_guard on public.shop_profiles;
create trigger shop_profiles_identity_guard
before insert or update on public.shop_profiles
for each row execute function private.enforce_shop_profile_identity();

-- Public logo delivery; writes are limited to the authenticated owner's own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-logos', 'shop-logos', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists shop_logo_public_read on storage.objects;
create policy shop_logo_public_read on storage.objects
for select to anon, authenticated
using (bucket_id = 'shop-logos');

drop policy if exists shop_logo_owner_insert on storage.objects;
create policy shop_logo_owner_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'shop-logos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists shop_logo_owner_update on storage.objects;
create policy shop_logo_owner_update on storage.objects
for update to authenticated
using (
  bucket_id = 'shop-logos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'shop-logos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists shop_logo_owner_delete on storage.objects;
create policy shop_logo_owner_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'shop-logos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

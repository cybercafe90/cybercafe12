-- Backward-compatible Smart Shop QR migration bridge.
-- Safe to apply after the username mapping migration; does not alter or delete legacy accounts, shops, payments or subscriptions.

create table if not exists public.smart_shop_usernames (
  username text primary key check (username ~ '^[a-z0-9_]{3,24}$'),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  welcome_email_status text not null default 'pending'
    check (welcome_email_status in ('pending', 'sending', 'sent', 'failed')),
  welcome_email_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.smart_shop_usernames enable row level security;
revoke all on table public.smart_shop_usernames from public, anon, authenticated;
grant all on table public.smart_shop_usernames to service_role;

-- Enforce the existing product rule: one shop profile per Auth account.
-- Abort safely rather than deleting or choosing between duplicate legacy shops.
do $migration$
begin
  if exists (
    select 1 from public.shop_profiles
    group by owner_id
    having count(*) > 1
  ) then
    raise exception 'Smart Shop migration blocked: duplicate shop_profiles.owner_id rows require manual reconciliation.';
  end if;
end
$migration$;

create unique index if not exists shop_profiles_owner_id_uidx
  on public.shop_profiles(owner_id);

-- Preserve usernames already used by the legacy Auth version.
-- Collisions are intentionally skipped for manual resolution; no user account is deleted or renamed.
insert into public.smart_shop_usernames (username, user_id)
select lower(btrim(u.raw_user_meta_data->>'smart_shop_username')), u.id
from auth.users u
where lower(btrim(coalesce(u.raw_user_meta_data->>'smart_shop_username',''))) ~ '^[a-z0-9_]{3,24}$'
on conflict do nothing;

create or replace function public.complete_smart_shop_registration(
  p_owner_id uuid,
  p_username text,
  p_shop jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text := lower(btrim(coalesce(p_username, '')));
  v_existing_username text;
  v_shop public.shop_profiles%rowtype;
  v_shop_name text := btrim(coalesce(p_shop->>'shop_name',''));
  v_owner_name text := btrim(coalesce(p_shop->>'owner_name',''));
  v_phone text := regexp_replace(coalesce(p_shop->>'phone',''), '[[:space:]()-]', '', 'g');
  v_slug text := btrim(coalesce(p_shop->>'slug',''));
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception using errcode = '42501', message = 'service_role_required';
  end if;
  if p_owner_id is null or v_username !~ '^[a-z0-9_]{3,24}$' then
    raise exception using errcode = '22023', message = 'invalid_account_details';
  end if;
  if jsonb_typeof(p_shop) <> 'object'
     or length(v_shop_name) < 2 or length(v_shop_name) > 100
     or length(v_owner_name) < 2 or length(v_owner_name) > 100
     or v_phone !~ '^\+?[0-9]{10,15}$'
     or coalesce(p_shop->>'public_display_consent','false') <> 'true'
     or length(v_slug) < 3 or length(v_slug) > 80
     or v_slug !~ '^[a-z0-9-]+$' then
    raise exception using errcode = '22023', message = 'invalid_shop_details';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_owner_id::text, 0));

  select username into v_existing_username
  from public.smart_shop_usernames
  where user_id = p_owner_id;

  if v_existing_username is not null and v_existing_username <> v_username then
    raise exception using errcode = '23505', message = 'username_already_assigned';
  end if;

  if v_existing_username is null then
    insert into public.smart_shop_usernames(username, user_id)
    values (v_username, p_owner_id)
    on conflict do nothing;

    select username into v_existing_username
    from public.smart_shop_usernames
    where user_id = p_owner_id;

    if v_existing_username is null then
      raise exception using errcode = '23505', message = 'username_already_taken';
    end if;
    if v_existing_username <> v_username then
      raise exception using errcode = '23505', message = 'username_already_assigned';
    end if;
  end if;

  select * into v_shop
  from public.shop_profiles
  where owner_id = p_owner_id
  order by created_at asc
  limit 1;

  if found then
    return to_jsonb(v_shop);
  end if;

  insert into public.shop_profiles (
    owner_id, shop_name, slug, owner_name, phone, email, category,
    description, address, facebook_url, instagram_url, google_reviews_url, whatsapp_number,
    upi_id, logo_path, plan_code, status, is_published, public_display_consent, public_display_consent_at
  ) values (
    p_owner_id, v_shop_name, v_slug, v_owner_name, v_phone,
    nullif(btrim(coalesce(p_shop->>'email','')), ''),
    coalesce(nullif(btrim(p_shop->>'category'), ''), 'Other'),
    left(btrim(coalesce(p_shop->>'description','')), 600),
    left(btrim(coalesce(p_shop->>'address','')), 300),
    nullif(btrim(coalesce(p_shop->>'facebook_url','')), ''),
    nullif(btrim(coalesce(p_shop->>'instagram_url','')), ''),
    nullif(btrim(coalesce(p_shop->>'google_reviews_url','')), ''),
    nullif(regexp_replace(coalesce(p_shop->>'whatsapp_number',''), '[^0-9]', '', 'g'), ''),
    nullif(btrim(coalesce(p_shop->>'upi_id','')), ''),
    nullif(btrim(coalesce(p_shop->>'logo_path','')), ''),
    'free', 'pending_payment', false, true, now()
  ) on conflict (owner_id) do nothing returning * into v_shop;

  if not found then
    select * into v_shop from public.shop_profiles where owner_id = p_owner_id order by created_at asc limit 1;
  end if;

  return to_jsonb(v_shop);
end;
$$;

revoke all on function public.complete_smart_shop_registration(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.complete_smart_shop_registration(uuid, text, jsonb) to service_role;

comment on function public.complete_smart_shop_registration(uuid, text, jsonb) is
  'Idempotently upgrades a verified Smart Shop QR account, assigns its username and creates its first shop profile in one transaction. Service-role only.';

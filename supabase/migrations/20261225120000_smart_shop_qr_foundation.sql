-- BABA'S SMART SHOP QR — isolated shop identity and public-profile foundation.
-- Apply only after reviewing this migration; this file is not applied to production by this commit.

create table if not exists public.shop_plans (
  code text primary key check (code ~ '^[a-z][a-z0-9_-]{1,30}$'),
  name text not null check (char_length(name) between 1 and 60),
  price_paise integer not null default 0 check (price_paise >= 0),
  duration_days integer check (duration_days is null or duration_days between 1 and 3660),
  features jsonb not null default '{}'::jsonb check (jsonb_typeof(features) = 'object'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.shop_plans (code, name, price_paise, duration_days, features)
values ('free', 'Free', 0, null, '{"photos":2,"analytics":false,"custom_theme":false}'::jsonb)
on conflict (code) do nothing;

create table if not exists public.shop_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  shop_name text not null check (char_length(trim(shop_name)) between 2 and 100),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(slug) between 3 and 70),
  owner_name text not null check (char_length(trim(owner_name)) between 2 and 100),
  phone text not null check (phone ~ '^[+]?[0-9]{10,15}$'),
  email text check (email is null or char_length(email) <= 254),
  category text not null check (char_length(category) between 2 and 60),
  description text not null default '' check (char_length(description) <= 600),
  address text not null default '' check (char_length(address) <= 300),
  logo_path text,
  facebook_url text,
  instagram_url text,
  whatsapp_number text check (whatsapp_number is null or whatsapp_number ~ '^[0-9]{10,15}$'),
  upi_id text check (upi_id is null or upi_id ~ '^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,50}$'),
  plan_code text not null default 'free' references public.shop_plans(code),
  status text not null default 'active' check (status in ('active','suspended','archived')),
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists shop_profiles_owner_created_idx
  on public.shop_profiles (owner_id, created_at desc);
create index if not exists shop_profiles_public_slug_idx
  on public.shop_profiles (slug) where is_published and status = 'active';

create table if not exists public.shop_subscriptions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shop_profiles(id) on delete cascade,
  plan_code text not null references public.shop_plans(code),
  amount_paise integer not null check (amount_paise >= 0),
  status text not null check (status in ('pending','active','expired','cancelled','failed','refunded')),
  provider text,
  provider_order_id text unique,
  provider_payment_id text unique,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists shop_subscriptions_shop_created_idx
  on public.shop_subscriptions (shop_id, created_at desc);

create table if not exists public.shop_scan_events (
  id bigint generated always as identity primary key,
  shop_id uuid not null references public.shop_profiles(id) on delete cascade,
  scanned_at timestamptz not null default now(),
  source text not null default 'qr' check (source in ('qr','direct','social','other'))
);

create index if not exists shop_scan_events_shop_scanned_idx
  on public.shop_scan_events (shop_id, scanned_at desc);

create table if not exists public.shop_audit_logs (
  id bigint generated always as identity primary key,
  shop_id uuid references public.shop_profiles(id) on delete set null,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (char_length(action) between 1 and 80),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

alter table public.shop_plans enable row level security;
alter table public.shop_profiles enable row level security;
alter table public.shop_subscriptions enable row level security;
alter table public.shop_scan_events enable row level security;
alter table public.shop_audit_logs enable row level security;

drop policy if exists shop_plans_public_active_read on public.shop_plans;
create policy shop_plans_public_active_read on public.shop_plans
  for select to anon, authenticated using (is_active);
drop policy if exists shop_plans_owner_manage on public.shop_plans;
create policy shop_plans_owner_manage on public.shop_plans
  for all to authenticated using ((select private.is_owner()))
  with check ((select private.is_owner()));

drop policy if exists shop_profiles_owner_read on public.shop_profiles;
create policy shop_profiles_owner_read on public.shop_profiles
  for select to authenticated using (owner_id = (select auth.uid()) or (select private.is_owner()));
drop policy if exists shop_profiles_owner_insert on public.shop_profiles;
create policy shop_profiles_owner_insert on public.shop_profiles
  for insert to authenticated with check (owner_id = (select auth.uid()));
drop policy if exists shop_profiles_owner_update on public.shop_profiles;
create policy shop_profiles_owner_update on public.shop_profiles
  for update to authenticated using (owner_id = (select auth.uid()) or (select private.is_owner()))
  with check (owner_id = (select auth.uid()) or (select private.is_owner()));
drop policy if exists shop_profiles_owner_delete on public.shop_profiles;
create policy shop_profiles_owner_delete on public.shop_profiles
  for delete to authenticated using (owner_id = (select auth.uid()) or (select private.is_owner()));

drop policy if exists shop_subscriptions_owner_read on public.shop_subscriptions;
create policy shop_subscriptions_owner_read on public.shop_subscriptions
  for select to authenticated using (
    exists (select 1 from public.shop_profiles p
      where p.id = shop_id and (p.owner_id = (select auth.uid()) or (select private.is_owner())))
  );
drop policy if exists shop_subscriptions_owner_manage on public.shop_subscriptions;
create policy shop_subscriptions_owner_manage on public.shop_subscriptions
  for all to authenticated using ((select private.is_owner()))
  with check ((select private.is_owner()));

drop policy if exists shop_scan_events_owner_read on public.shop_scan_events;
create policy shop_scan_events_owner_read on public.shop_scan_events
  for select to authenticated using (
    exists (select 1 from public.shop_profiles p
      where p.id = shop_id and (p.owner_id = (select auth.uid()) or (select private.is_owner())))
  );

drop policy if exists shop_audit_logs_owner_read on public.shop_audit_logs;
create policy shop_audit_logs_owner_read on public.shop_audit_logs
  for select to authenticated using ((select private.is_owner()));

-- Public pages receive only explicitly selected public fields. Raw profile rows remain private.
create or replace function public.get_public_shop_profile(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select pg_catalog.jsonb_build_object(
    'id', p.id,
    'shop_name', p.shop_name,
    'slug', p.slug,
    'owner_name', p.owner_name,
    'phone', p.phone,
    'email', p.email,
    'category', p.category,
    'description', p.description,
    'address', p.address,
    'logo_path', p.logo_path,
    'facebook_url', p.facebook_url,
    'instagram_url', p.instagram_url,
    'whatsapp_number', p.whatsapp_number,
    'upi_id', p.upi_id,
    'plan_code', p.plan_code
  )
  from public.shop_profiles p
  where p.slug = p_slug
    and p.is_published = true
    and p.status = 'active'
  limit 1;
$function$;

revoke all on function public.get_public_shop_profile(text) from public;
grant execute on function public.get_public_shop_profile(text) to anon, authenticated;

-- The QR target is derived from a configurable canonical origin, never persisted as a shop identity.
comment on table public.shop_profiles is
  'BABA SMART SHOP QR. Permanent shop UUID/slug is independent of the configured public domain.';
comment on column public.shop_profiles.slug is
  'Stable public identifier. Keep unchanged during domain migration so printed QR codes can be redirected.';

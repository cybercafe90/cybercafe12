-- Smart Shop QR paid plans and optional monthly servicing.
alter table public.shop_profiles
  add column if not exists plan_expires_at timestamptz,
  add column if not exists service_addon_expires_at timestamptz;

insert into public.shop_plans (code, name, price_paise, duration_days, features, is_active)
values
  ('free', 'Free', 0, null, '{"photos":2,"analytics":false,"custom_theme":false,"qr_styles":2,"description":"Permanent basic shop profile"}'::jsonb, true),
  ('basic', 'Basic', 29900, 365, '{"photos":2,"analytics":false,"custom_theme":false,"qr_styles":2,"description":"Digital shop profile, permanent QR, UPI, WhatsApp, phone and social links"}'::jsonb, true),
  ('starter', 'Starter', 49900, 365, '{"photos":5,"analytics":true,"analytics_days":30,"custom_theme":true,"qr_styles":2,"print_exports":true,"description":"Premium QR designs, print-ready downloads, up to 5 photos and basic analytics"}'::jsonb, true),
  ('pro', 'Pro', 99900, 365, '{"photos":15,"analytics":true,"analytics_days":365,"advanced_analytics":true,"reports":true,"offers":true,"description":"Advanced analytics, 12-month history, reports, offers and premium profile"}'::jsonb, true),
  ('business', 'Business', 199900, 365, '{"photos":30,"analytics":true,"analytics_days":365,"advanced_analytics":true,"reports":true,"offers":true,"custom_branding":true,"banners":true,"priority_support":true,"description":"Custom branding, promotional banners, downloadable reports and priority support"}'::jsonb, true),
  ('service_monthly', 'Monthly Servicing', 9900, 30, '{"service_addon":true,"description":"Optional monthly profile updates, QR branding assistance, photo/promotional updates, basic support and monthly performance report"}'::jsonb, true)
on conflict (code) do update set
  name = excluded.name,
  price_paise = excluded.price_paise,
  duration_days = excluded.duration_days,
  features = excluded.features,
  is_active = true,
  updated_at = now();

create table if not exists public.shop_payment_orders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  shop_id uuid not null references public.shop_profiles(id) on delete cascade,
  purchase_type text not null check (purchase_type in ('plan','service_addon')),
  plan_code text not null references public.shop_plans(code),
  amount_paise integer not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  provider text not null default 'razorpay' check (provider = 'razorpay'),
  provider_order_id text not null unique,
  provider_payment_id text unique,
  status text not null default 'pending' check (status in ('pending','paid','failed','refunded')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists shop_payment_orders_owner_created_idx
  on public.shop_payment_orders (owner_id, created_at desc);
create index if not exists shop_payment_orders_shop_created_idx
  on public.shop_payment_orders (shop_id, created_at desc);
alter table public.shop_payment_orders enable row level security;
drop policy if exists shop_payment_orders_owner_read on public.shop_payment_orders;
create policy shop_payment_orders_owner_read on public.shop_payment_orders
  for select to authenticated using (owner_id = (select auth.uid()) or (select private.is_owner()));

create table if not exists public.shop_service_subscriptions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shop_profiles(id) on delete cascade,
  amount_paise integer not null check (amount_paise > 0),
  status text not null check (status in ('active','expired','cancelled','refunded')),
  provider text not null default 'razorpay',
  provider_order_id text not null unique,
  provider_payment_id text not null unique,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists shop_service_subscriptions_shop_end_idx
  on public.shop_service_subscriptions (shop_id, ends_at desc);
alter table public.shop_service_subscriptions enable row level security;
drop policy if exists shop_service_subscriptions_owner_read on public.shop_service_subscriptions;
create policy shop_service_subscriptions_owner_read on public.shop_service_subscriptions
  for select to authenticated using (
    exists (select 1 from public.shop_profiles p
      where p.id = shop_id and (p.owner_id = (select auth.uid()) or (select private.is_owner())))
  );

create or replace function public.activate_shop_payment(
  p_provider_order_id text,
  p_provider_payment_id text,
  p_amount_paise integer,
  p_currency text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.shop_payment_orders%rowtype;
  v_duration integer;
  v_start timestamptz;
  v_end timestamptz;
begin
  if p_currency <> 'INR' or p_amount_paise <= 0
     or p_provider_order_id is null or p_provider_payment_id is null then
    raise exception 'Invalid payment details';
  end if;

  select * into v_order
  from public.shop_payment_orders
  where provider_order_id = p_provider_order_id
  for update;

  if not found then
    return jsonb_build_object('activated', false, 'reason', 'order_not_found');
  end if;

  if v_order.amount_paise <> p_amount_paise or v_order.currency <> p_currency then
    return jsonb_build_object('activated', false, 'reason', 'amount_mismatch');
  end if;

  if v_order.status = 'paid' then
    return jsonb_build_object('activated', true, 'duplicate', true, 'purchase_type', v_order.purchase_type);
  end if;

  if v_order.status <> 'pending' then
    return jsonb_build_object('activated', false, 'reason', 'order_not_pending');
  end if;

  select duration_days into v_duration
  from public.shop_plans
  where code = v_order.plan_code and is_active = true;

  if v_duration is null or v_duration < 1 then
    raise exception 'Plan duration is not configured';
  end if;

  update public.shop_payment_orders
  set status = 'paid', provider_payment_id = p_provider_payment_id, paid_at = now()
  where id = v_order.id and status = 'pending';

  if v_order.purchase_type = 'plan' then
    select greatest(coalesce(plan_expires_at, now()), now()) into v_start
    from public.shop_profiles where id = v_order.shop_id for update;
    v_end := v_start + make_interval(days => v_duration);

    insert into public.shop_subscriptions
      (shop_id, plan_code, amount_paise, status, provider, provider_order_id, provider_payment_id, starts_at, ends_at)
    values
      (v_order.shop_id, v_order.plan_code, v_order.amount_paise, 'active', 'razorpay',
       v_order.provider_order_id, p_provider_payment_id, v_start, v_end);

    update public.shop_profiles
    set plan_code = v_order.plan_code, plan_expires_at = v_end, updated_at = now()
    where id = v_order.shop_id;
  else
    select greatest(coalesce(service_addon_expires_at, now()), now()) into v_start
    from public.shop_profiles where id = v_order.shop_id for update;
    v_end := v_start + make_interval(days => v_duration);

    insert into public.shop_service_subscriptions
      (shop_id, amount_paise, status, provider, provider_order_id, provider_payment_id, starts_at, ends_at)
    values
      (v_order.shop_id, v_order.amount_paise, 'active', 'razorpay',
       v_order.provider_order_id, p_provider_payment_id, v_start, v_end);

    update public.shop_profiles
    set service_addon_expires_at = v_end, updated_at = now()
    where id = v_order.shop_id;
  end if;

  return jsonb_build_object('activated', true, 'duplicate', false, 'purchase_type', v_order.purchase_type);
end;
$function$;

revoke all on function public.activate_shop_payment(text, text, integer, text) from public, anon, authenticated;
grant execute on function public.activate_shop_payment(text, text, integer, text) to service_role;

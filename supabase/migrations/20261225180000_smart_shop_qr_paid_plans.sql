-- Smart Shop QR paid plans and optional monthly servicing.
alter table public.shop_profiles
  add column if not exists plan_expires_at timestamptz,
  add column if not exists service_addon_expires_at timestamptz;

insert into public.shop_plans (code, name, price_paise, duration_days, features, is_active)
values
  ('free', 'Free', 0, null, '{"analytics":false,"analytics_days":0,"qr_styles":1,"description":"Public shop profile, permanent QR, logo, contact, directions, UPI and social links"}'::jsonb, true),
  ('basic', 'Basic', 29900, 365, '{"analytics":false,"analytics_days":0,"qr_styles":2,"svg_downloads":true,"print_exports":true,"description":"Everything in Free plus premium branded QR, SVG and A4 print downloads"}'::jsonb, true),
  ('starter', 'Starter', 49900, 365, '{"analytics":true,"analytics_days":30,"qr_styles":2,"svg_downloads":true,"print_exports":true,"description":"Everything in Basic plus 30-day privacy-friendly scan analytics"}'::jsonb, true),
  ('pro', 'Pro', 99900, 365, '{"analytics":true,"analytics_days":365,"qr_styles":2,"svg_downloads":true,"print_exports":true,"priority_support":true,"description":"Everything in Starter plus 12-month scan history and priority support"}'::jsonb, true),
  ('business', 'Business', 199900, 365, '{"analytics":true,"analytics_days":365,"qr_styles":2,"svg_downloads":true,"print_exports":true,"priority_support":true,"assisted_setup":true,"description":"Everything in Pro plus priority business support and assisted setup"}'::jsonb, true),
  ('service_monthly', 'Monthly Servicing', 9900, 30, '{"service_addon":true,"description":"Optional monthly shop profile and contact updates, QR design assistance, promotional copy updates and basic support"}'::jsonb, true)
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
create index if not exists shop_payment_orders_pending_lookup_idx
  on public.shop_payment_orders (shop_id, purchase_type, plan_code, created_at desc)
  where status = 'pending';
create index if not exists shop_profiles_plan_code_idx on public.shop_profiles(plan_code);
create index if not exists shop_subscriptions_plan_code_idx on public.shop_subscriptions(plan_code);
create index if not exists shop_payment_orders_plan_code_idx on public.shop_payment_orders(plan_code);
create index if not exists shop_audit_logs_shop_id_idx
  on public.shop_audit_logs(shop_id);
create index if not exists shop_audit_logs_actor_id_idx
  on public.shop_audit_logs(actor_id);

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
security invoker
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
    if v_order.provider_payment_id = p_provider_payment_id then
      return jsonb_build_object('activated', true, 'duplicate', true, 'purchase_type', v_order.purchase_type);
    end if;
    return jsonb_build_object('activated', false, 'reason', 'order_already_paid_with_another_payment');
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


-- Effective entitlements are evaluated against expiry immediately; the scheduled
-- task below also normalizes stored subscription statuses every 15 minutes.
create or replace function public.get_shop_entitlement(p_shop_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  select jsonb_build_object(
    'plan_code', case
      when p.plan_code in ('basic','starter','pro','business')
        and p.plan_expires_at > now() then p.plan_code
      else 'free'
    end,
    'plan_active', p.plan_code in ('basic','starter','pro','business') and p.plan_expires_at > now(),
    'plan_expires_at', p.plan_expires_at,
    'analytics_days', case
      when p.plan_code = 'starter' and p.plan_expires_at > now() then 30
      when p.plan_code in ('pro','business') and p.plan_expires_at > now() then 365
      else 0
    end,
    'service_addon_expires_at', p.service_addon_expires_at,
    'service_active', exists (
      select 1 from public.shop_service_subscriptions s
      where s.shop_id = p.id and s.status = 'active' and s.starts_at <= now() and s.ends_at > now()
    )
  )
  from public.shop_profiles p
  where p.id = p_shop_id and p.owner_id = (select auth.uid());
$function$;
revoke all on function public.get_shop_entitlement(uuid) from public, anon;
grant execute on function public.get_shop_entitlement(uuid) to authenticated;

create or replace function public.get_shop_scan_analytics(
  p_shop_id uuid,
  p_days integer default 30
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  with owner_shop as (
    select p.id,
      case
        when p.plan_code = 'starter' and p.plan_expires_at > now() then 30
        when p.plan_code in ('pro','business') and p.plan_expires_at > now() then 365
        else 0
      end as allowed_days,
      case
        when p.plan_code in ('starter','pro','business') and p.plan_expires_at > now() then p.plan_code
        else 'free'
      end as effective_plan
    from public.shop_profiles p
    where p.id = p_shop_id and p.owner_id = (select auth.uid())
  ),
  settings as (
    select greatest(1, least(coalesce(p_days, 30), s.allowed_days)) as days,
      (now() at time zone 'Asia/Kolkata')::date as today,
      s.allowed_days,
      s.effective_plan,
      least(coalesce(p_days, 30), s.allowed_days) > 30 as monthly
    from owner_shop s
  ),
  daily as (
    select
      case when cfg.monthly then date_trunc('month', e.visit_day)::date else e.visit_day end as day,
      count(*)::integer as visits
    from public.shop_scan_events e
    join owner_shop s on s.id = e.shop_id
    cross join settings cfg
    where cfg.allowed_days > 0
      and e.visit_day >= cfg.today - (cfg.days - 1)
      and e.visit_day <= cfg.today
    group by 1
  ),
  today_visits as (
    select count(*)::integer as visits
    from public.shop_scan_events e
    join owner_shop s on s.id = e.shop_id
    cross join settings cfg
    where cfg.allowed_days > 0 and e.visit_day = cfg.today
  ),
  calendar as (
    select generate_series(
      case when cfg.monthly
        then date_trunc('month', cfg.today - ((cfg.days - 1) * interval '1 day'))::date
        else cfg.today - (cfg.days - 1)
      end,
      case when cfg.monthly then date_trunc('month', cfg.today)::date else cfg.today end,
      case when cfg.monthly then interval '1 month' else interval '1 day' end
    )::date as day
    from settings cfg
    where cfg.allowed_days > 0
  )
  select case
    when not exists (select 1 from owner_shop) then '{}'::jsonb
    else jsonb_build_object(
      'entitled', (select allowed_days > 0 from settings),
      'plan_code', (select effective_plan from settings),
      'total', coalesce((select sum(d.visits) from daily d), 0),
      'today', coalesce((select visits from today_visits), 0),
      'daily', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'date', to_char(c.day, 'YYYY-MM-DD'),
            'visits', coalesce(d.visits, 0)
          ) order by c.day
        )
        from calendar c
        left join daily d on d.day = c.day
      ), '[]'::jsonb)
    )
  end;
$function$;
revoke all on function public.get_shop_scan_analytics(uuid, integer) from public, anon;
grant execute on function public.get_shop_scan_analytics(uuid, integer) to authenticated;

create or replace function private.expire_shop_subscriptions()
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.shop_subscriptions
  set status = 'expired', updated_at = now()
  where status = 'active' and ends_at is not null and ends_at <= now();

  update public.shop_service_subscriptions
  set status = 'expired'
  where status = 'active' and ends_at <= now();

  update public.shop_profiles
  set plan_code = 'free', updated_at = now()
  where plan_code <> 'free'
    and plan_expires_at is not null
    and plan_expires_at <= now();
end;
$function$;
revoke all on function private.expire_shop_subscriptions() from public, anon, authenticated;

do $schedule$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'smart-shop-subscription-expiry';
    perform cron.schedule(
      'smart-shop-subscription-expiry',
      '*/15 * * * *',
      'select private.expire_shop_subscriptions();'
    );
  end if;
end;
$schedule$;

revoke all on public.shop_payment_orders, public.shop_service_subscriptions from public, anon;
grant select on public.shop_payment_orders, public.shop_service_subscriptions to authenticated;
grant all on public.shop_payment_orders, public.shop_service_subscriptions to service_role;

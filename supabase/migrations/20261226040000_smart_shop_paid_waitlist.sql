-- Smart Shop QR: paid-only registration, waitlist and webhook publication.
-- Keep the legacy free plan row for historical foreign-key references, but make it unavailable for sale.
update public.shop_plans set is_active = false, updated_at = now() where code = 'free';

-- Existing free profiles must not remain publicly accessible.
update public.shop_profiles
set is_published = false,
    status = case when status in ('archived', 'suspended') then status else 'pending_payment' end,
    updated_at = now()
where plan_code = 'free'
   or plan_expires_at is null
   or plan_expires_at <= now()
   or not exists (
     select 1 from public.shop_subscriptions s
     where s.shop_id = shop_profiles.id
       and s.plan_code = shop_profiles.plan_code
       and s.status = 'active'
       and s.starts_at <= now()
       and s.ends_at > now()
   );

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
    and p.public_display_consent = true
    and p.plan_code in ('basic', 'starter', 'pro', 'business')
    and p.plan_expires_at > pg_catalog.now()
    and exists (
      select 1
      from public.shop_subscriptions s
      where s.shop_id = p.id
        and s.plan_code = p.plan_code
        and s.status = 'active'
        and s.starts_at <= pg_catalog.now()
        and s.ends_at > pg_catalog.now()
    )
  limit 1;
$function$;

create or replace function public.get_shop_entitlement(p_shop_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $function$
  select pg_catalog.jsonb_build_object(
    'plan_code', case
      when p.plan_code in ('basic','starter','pro','business')
        and p.plan_expires_at > pg_catalog.now()
        and exists (
          select 1 from public.shop_subscriptions s
          where s.shop_id = p.id and s.plan_code = p.plan_code
            and s.status = 'active' and s.starts_at <= pg_catalog.now()
            and s.ends_at > pg_catalog.now()
        ) then p.plan_code
      when p.plan_code in ('basic','starter','pro','business')
        and (p.plan_expires_at is null or p.plan_expires_at <= pg_catalog.now()) then 'expired'
      else 'pending'
    end,
    'plan_active', p.plan_code in ('basic','starter','pro','business')
      and p.plan_expires_at > pg_catalog.now()
      and exists (
        select 1 from public.shop_subscriptions s
        where s.shop_id = p.id
          and s.plan_code = p.plan_code
          and s.status = 'active'
          and s.starts_at <= pg_catalog.now()
          and s.ends_at > pg_catalog.now()
      ),
    'plan_expires_at', p.plan_expires_at,
    'analytics_days', case
      when p.plan_code = 'starter' and p.plan_expires_at > pg_catalog.now() then 30
      when p.plan_code in ('pro','business') and p.plan_expires_at > pg_catalog.now() then 365
      else 0
    end,
    'service_addon_expires_at', p.service_addon_expires_at,
    'service_active', exists (
      select 1 from public.shop_service_subscriptions s
      where s.shop_id = p.id and s.status = 'active'
        and s.starts_at <= pg_catalog.now() and s.ends_at > pg_catalog.now()
    )
  )
  from public.shop_profiles p
  where p.id = p_shop_id and p.owner_id = (select auth.uid());
$function$;

alter table public.shop_profiles drop constraint if exists shop_profiles_status_check;
alter table public.shop_profiles add constraint shop_profiles_status_check
  check (status = any (array['active','pending_payment','suspended','archived']));

-- Prevent an authenticated shop owner from granting themselves a paid plan or publication.
create or replace function private.enforce_shop_payment_gate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  -- Only trusted server-side service-role calls may alter payment/publication fields.
  -- Owner/admin browser sessions must never bypass payment verification.
  if auth.uid() is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.plan_code := 'free';
    new.plan_expires_at := null;
    new.is_published := false;
    new.status := 'pending_payment';
    new.service_addon_expires_at := null;
    return new;
  end if;

  if new.plan_code is distinct from old.plan_code
     or new.plan_expires_at is distinct from old.plan_expires_at
     or new.service_addon_expires_at is distinct from old.service_addon_expires_at
     or (new.is_published is distinct from old.is_published and new.is_published is true)
     or (new.status is distinct from old.status and new.status not in ('suspended', 'archived')) then
    raise exception 'Paid activation and publication require verified payment'
      using errcode = '42501';
  end if;
  return new;
end;
$function$;

drop trigger if exists enforce_shop_payment_gate on public.shop_profiles;
create trigger enforce_shop_payment_gate
before insert or update on public.shop_profiles
for each row execute function private.enforce_shop_payment_gate();

-- The signed Razorpay webhook calls this function only after verifying the captured payment.
create or replace function public.activate_shop_payment(
  p_provider_order_id text,
  p_provider_payment_id text,
  p_amount_paise integer,
  p_currency text
)
returns jsonb
language plpgsql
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
    return pg_catalog.jsonb_build_object('activated', false, 'reason', 'order_not_found');
  end if;

  if v_order.amount_paise <> p_amount_paise or v_order.currency <> p_currency then
    return pg_catalog.jsonb_build_object('activated', false, 'reason', 'amount_mismatch');
  end if;

  if v_order.status = 'paid' then
    if v_order.provider_payment_id = p_provider_payment_id then
      return pg_catalog.jsonb_build_object('activated', true, 'duplicate', true, 'purchase_type', v_order.purchase_type);
    end if;
    return pg_catalog.jsonb_build_object('activated', false, 'reason', 'order_already_paid_with_another_payment');
  end if;

  if v_order.status <> 'pending' then
    return pg_catalog.jsonb_build_object('activated', false, 'reason', 'order_not_pending');
  end if;

  select duration_days into v_duration
  from public.shop_plans
  where code = v_order.plan_code and is_active = true;

  if v_duration is null or v_duration < 1 then
    raise exception 'Plan duration is not configured';
  end if;

  update public.shop_payment_orders
  set status = 'paid', provider_payment_id = p_provider_payment_id, paid_at = pg_catalog.now()
  where id = v_order.id and status = 'pending';

  if v_order.purchase_type = 'plan' then
    select greatest(coalesce(plan_expires_at, pg_catalog.now()), pg_catalog.now()) into v_start
    from public.shop_profiles where id = v_order.shop_id for update;
    if v_start is null then
      raise exception 'Shop registration not found';
    end if;
    v_end := v_start + pg_catalog.make_interval(days => v_duration);

    insert into public.shop_subscriptions
      (shop_id, plan_code, amount_paise, status, provider, provider_order_id, provider_payment_id, starts_at, ends_at)
    values
      (v_order.shop_id, v_order.plan_code, v_order.amount_paise, 'active', 'razorpay',
       v_order.provider_order_id, p_provider_payment_id, v_start, v_end);

    update public.shop_profiles
    set plan_code = v_order.plan_code, plan_expires_at = v_end,
        status = 'active', is_published = true, updated_at = pg_catalog.now()
    where id = v_order.shop_id;
  else
    select greatest(coalesce(service_addon_expires_at, pg_catalog.now()), pg_catalog.now()) into v_start
    from public.shop_profiles where id = v_order.shop_id for update;
    if v_start is null then
      raise exception 'Shop registration not found';
    end if;
    v_end := v_start + pg_catalog.make_interval(days => v_duration);

    insert into public.shop_service_subscriptions
      (shop_id, amount_paise, status, provider, provider_order_id, provider_payment_id, starts_at, ends_at)
    values
      (v_order.shop_id, v_order.amount_paise, 'active', 'razorpay',
       v_order.provider_order_id, p_provider_payment_id, v_start, v_end);

    update public.shop_profiles
    set service_addon_expires_at = v_end, updated_at = pg_catalog.now()
    where id = v_order.shop_id;
  end if;

  return pg_catalog.jsonb_build_object('activated', true, 'duplicate', false, 'purchase_type', v_order.purchase_type);
end;
$function$;

-- Expired plans are not publicly resolvable even before the next maintenance job runs.


-- Only the server-side Razorpay webhook (service_role) may activate a paid plan.
revoke all on function public.activate_shop_payment(text, text, integer, text) from public, anon, authenticated;
grant execute on function public.activate_shop_payment(text, text, integer, text) to service_role;

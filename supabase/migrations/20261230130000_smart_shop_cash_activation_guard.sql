-- Allow an authenticated owner to activate a shop only after a matching active subscription
-- has already been inserted by the owner-only cash confirmation RPC.
create or replace function private.enforce_shop_payment_gate()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_paid_subscription boolean := false;
begin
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
     or new.service_addon_expires_at is distinct from old.service_addon_expires_at then
    select exists (
      select 1
      from public.shop_subscriptions s
      where s.shop_id = old.id
        and s.plan_code = new.plan_code
        and s.status = 'active'
        and s.starts_at <= pg_catalog.now()
        and s.ends_at > pg_catalog.now()
    )
    and new.plan_code in ('basic','starter','pro','business')
    and new.plan_expires_at > pg_catalog.now()
    into v_paid_subscription;

    if not private.is_owner() or not v_paid_subscription
       or new.service_addon_expires_at is distinct from old.service_addon_expires_at then
      raise exception 'Plan entitlements require a matching verified or owner-confirmed subscription'
        using errcode = '42501';
    end if;
  else
    select exists (
      select 1
      from public.shop_subscriptions s
      where s.shop_id = old.id
        and s.plan_code = new.plan_code
        and s.status = 'active'
        and s.starts_at <= pg_catalog.now()
        and s.ends_at > pg_catalog.now()
    )
    and new.plan_code in ('basic','starter','pro','business')
    and new.plan_expires_at > pg_catalog.now()
    into v_paid_subscription;
  end if;

  if new.status is distinct from old.status then
    if new.status in ('suspended','archived') then
      null;
    elsif new.status = 'active' then
      if not private.is_owner() or not v_paid_subscription then
        raise exception 'Only an administrator may activate a shop with a valid active subscription'
          using errcode = '42501';
      end if;
    else
      raise exception 'Invalid shop status transition' using errcode = '42501';
    end if;
  end if;

  if new.is_published is distinct from old.is_published and new.is_published then
    if not private.is_owner()
       or new.status <> 'active'
       or new.public_display_consent is not true
       or not v_paid_subscription then
      raise exception 'Only an administrator may publish a shop with a valid active subscription and customer consent'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$function$;

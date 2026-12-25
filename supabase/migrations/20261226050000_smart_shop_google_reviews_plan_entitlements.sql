-- Smart Shop QR: Google Reviews links, server-derived plan entitlements and owner plan controls.
alter table public.shop_profiles
  add column if not exists google_reviews_url text;

alter table public.shop_profiles
  drop constraint if exists shop_profiles_google_reviews_url_check;
alter table public.shop_profiles
  add constraint shop_profiles_google_reviews_url_check
  check (google_reviews_url is null or
    (google_reviews_url ~* '^https?://' and length(google_reviews_url) <= 2048));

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
    'google_reviews_url', p.google_reviews_url,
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
      select 1 from public.shop_subscriptions s
      where s.shop_id = p.id and s.plan_code = p.plan_code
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
security invoker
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
        where s.shop_id = p.id and s.plan_code = p.plan_code
          and s.status = 'active' and s.starts_at <= pg_catalog.now()
          and s.ends_at > pg_catalog.now()
      ),
    'plan_expires_at', p.plan_expires_at,
    'features', case
      when p.plan_code in ('basic','starter','pro','business')
        and p.plan_expires_at > pg_catalog.now()
        and exists (
          select 1 from public.shop_subscriptions s
          where s.shop_id = p.id and s.plan_code = p.plan_code
            and s.status = 'active' and s.starts_at <= pg_catalog.now()
            and s.ends_at > pg_catalog.now()
        ) then coalesce(pl.features, '{}'::jsonb)
      else '{}'::jsonb
    end,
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
  left join public.shop_plans pl on pl.code = p.plan_code
  where p.id = p_shop_id and p.owner_id = (select auth.uid());
$function$;

revoke all on function public.get_shop_entitlement(uuid) from public, anon;
grant execute on function public.get_shop_entitlement(uuid) to authenticated;

create or replace function public.admin_update_shop_plan_features(
  p_plan_code text,
  p_features jsonb
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not private.is_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if p_plan_code not in ('basic','starter','pro','business')
     or pg_catalog.jsonb_typeof(p_features) <> 'object'
     or (p_features - array[
       'svg_downloads','print_exports','analytics','analytics_days',
       'priority_support','assisted_setup','qr_styles'
     ]) <> '{}'::jsonb then
    raise exception 'Invalid plan feature configuration';
  end if;
  update public.shop_plans
  set features = coalesce(features, '{}'::jsonb) || p_features,
      updated_at = pg_catalog.now()
  where code = p_plan_code;
  if not found then raise exception 'Plan not found'; end if;
  return true;
end;
$function$;
revoke all on function public.admin_update_shop_plan_features(text,jsonb) from public, anon;
grant execute on function public.admin_update_shop_plan_features(text,jsonb) to authenticated;

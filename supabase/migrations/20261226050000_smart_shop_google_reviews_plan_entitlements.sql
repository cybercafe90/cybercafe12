-- Smart Shop QR: Google Reviews links, server-derived plan entitlements and owner plan controls.
alter table public.shop_profiles
  add column if not exists google_reviews_url text;

alter table public.shop_profiles
  drop constraint if exists shop_profiles_google_reviews_url_check;
alter table public.shop_profiles
  add constraint shop_profiles_google_reviews_url_check
  check (google_reviews_url is null or
    (google_reviews_url ~* '^https?://(g\\.page|maps\\.app\\.goo\\.gl|google\\.com|www\\.google\\.com|search\\.google\\.com)(/|$)' and length(google_reviews_url) <= 2048));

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
      when coalesce((pl.features->>'analytics')::boolean,false) and p.plan_expires_at > pg_catalog.now()
        and exists (select 1 from public.shop_subscriptions s where s.shop_id=p.id and s.plan_code=p.plan_code and s.status='active' and s.starts_at<=pg_catalog.now() and s.ends_at>pg_catalog.now())
        then least(365,greatest(1,coalesce(nullif((pl.features->>'analytics_days')::integer,0),30)))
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
     ]) <> '{}'::jsonb
     or (p_features ? 'analytics' and pg_catalog.jsonb_typeof(p_features->'analytics') <> 'boolean')
     or (p_features ? 'svg_downloads' and pg_catalog.jsonb_typeof(p_features->'svg_downloads') <> 'boolean')
     or (p_features ? 'print_exports' and pg_catalog.jsonb_typeof(p_features->'print_exports') <> 'boolean')
     or (p_features ? 'priority_support' and pg_catalog.jsonb_typeof(p_features->'priority_support') <> 'boolean')
     or (p_features ? 'assisted_setup' and pg_catalog.jsonb_typeof(p_features->'assisted_setup') <> 'boolean')
     or (p_features ? 'qr_styles' and (pg_catalog.jsonb_typeof(p_features->'qr_styles') <> 'number' or (p_features->>'qr_styles')::integer not in (1,2)))
     or (p_features ? 'analytics_days' and (pg_catalog.jsonb_typeof(p_features->'analytics_days') <> 'number' or (p_features->>'analytics_days')::integer not between 1 and 365)) then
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


-- Analytics entitlement is enforced in the database, not only hidden in the UI.
create or replace function public.get_shop_scan_analytics(
  p_shop_id uuid,
  p_days integer default 30
) returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  with owner_shop as (
    select p.id,
      case
        when coalesce((pl.features->>'analytics')::boolean, false)
          and p.plan_expires_at > pg_catalog.now()
          and exists (
            select 1 from public.shop_subscriptions s
            where s.shop_id = p.id and s.plan_code = p.plan_code
              and s.status = 'active' and s.starts_at <= pg_catalog.now()
              and s.ends_at > pg_catalog.now()
          )
        then least(365, greatest(1, coalesce(nullif((pl.features->>'analytics_days')::integer, 0), 30)))
        else 0
      end as allowed_days,
      case when p.plan_code in ('basic','starter','pro','business')
        and p.plan_expires_at > pg_catalog.now() then p.plan_code else 'free' end as effective_plan
    from public.shop_profiles p
    left join public.shop_plans pl on pl.code = p.plan_code
    where p.id = p_shop_id and p.owner_id = (select auth.uid())
  ),
  settings as (
    select greatest(1, least(coalesce(p_days,30), s.allowed_days)) as days,
      (pg_catalog.now() at time zone 'Asia/Kolkata')::date as today,
      s.allowed_days,
      s.effective_plan,
      least(coalesce(p_days,30),s.allowed_days) > 30 as monthly
    from owner_shop s
  ),
  daily as (
    select case when cfg.monthly then pg_catalog.date_trunc('month',e.visit_day)::date else e.visit_day end as day,
      count(*)::integer as visits
    from public.shop_scan_events e
    join owner_shop s on s.id=e.shop_id
    cross join settings cfg
    where cfg.allowed_days>0
      and e.visit_day >= cfg.today-(cfg.days-1)
      and e.visit_day <= cfg.today
    group by 1
  ),
  today_visits as (
    select count(*)::integer as visits
    from public.shop_scan_events e
    join owner_shop s on s.id=e.shop_id
    cross join settings cfg
    where cfg.allowed_days>0 and e.visit_day=cfg.today
  ),
  calendar as (
    select pg_catalog.generate_series(
      case when cfg.monthly
        then pg_catalog.date_trunc('month',cfg.today-((cfg.days-1)*interval '1 day'))::date
        else cfg.today-(cfg.days-1) end,
      case when cfg.monthly then pg_catalog.date_trunc('month',cfg.today)::date else cfg.today end,
      case when cfg.monthly then interval '1 month' else interval '1 day' end
    )::date as day
    from settings cfg where cfg.allowed_days>0
  )
  select case
    when not exists(select 1 from owner_shop) then '{}'::jsonb
    else pg_catalog.jsonb_build_object(
      'entitled',(select allowed_days>0 from settings),
      'plan_code',(select effective_plan from settings),
      'total',coalesce((select sum(d.visits) from daily d),0),
      'today',coalesce((select visits from today_visits),0),
      'daily',coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'date',pg_catalog.to_char(c.day,'YYYY-MM-DD'),
          'visits',coalesce(d.visits,0)
        ) order by c.day)
        from calendar c left join daily d on d.day=c.day
      ),'[]'::jsonb)
    )
  end;
$function$;
revoke all on function public.get_shop_scan_analytics(uuid,integer) from public,anon;
grant execute on function public.get_shop_scan_analytics(uuid,integer) to authenticated;

-- Priority support tickets are available only to plans whose feature flag permits them.
create or replace function private.enforce_shop_support_entitlement()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_allowed boolean;
begin
  if private.is_owner() then return new; end if;
  select (
    coalesce((pl.features->>'priority_support')::boolean,false)
    or coalesce((pl.features->>'assisted_setup')::boolean,false)
  ) and p.plan_expires_at > pg_catalog.now()
    and exists (
      select 1 from public.shop_subscriptions s
      where s.shop_id=p.id and s.plan_code=p.plan_code
        and s.status='active' and s.starts_at<=pg_catalog.now()
        and s.ends_at>pg_catalog.now()
    )
  into v_allowed
  from public.shop_profiles p
  join public.shop_plans pl on pl.code=p.plan_code
  where p.id=new.shop_id and p.owner_id=(select auth.uid());

  if not coalesce(v_allowed,false) then
    raise exception 'Priority service requests require an active Pro or Business feature entitlement'
      using errcode='42501';
  end if;
  return new;
end;
$function$;

drop trigger if exists enforce_shop_support_entitlement on public.shop_service_requests;
create trigger enforce_shop_support_entitlement
before insert on public.shop_service_requests
for each row execute function private.enforce_shop_support_entitlement();

-- Privacy-preserving Smart Shop QR analytics and owner-only reporting.
-- Review and apply only in an isolated Supabase environment before production.

alter table public.shop_scan_events
  add column if not exists visit_day date,
  add column if not exists visitor_hash text;

create unique index if not exists shop_scan_events_daily_visitor_uidx
  on public.shop_scan_events (shop_id, visit_day, visitor_hash)
  where visit_day is not null and visitor_hash is not null;

create index if not exists shop_scan_events_shop_day_idx
  on public.shop_scan_events (shop_id, visit_day desc);

-- Visitors are recorded only by the server-side Edge Function using a daily HMAC
-- of the source IP. Raw IP addresses and user agents are never stored.
revoke insert, update, delete on public.shop_scan_events from anon, authenticated;
grant select on public.shop_scan_events to authenticated;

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
  with settings as (
    select greatest(1, least(coalesce(p_days, 30), 90)) as days,
           (now() at time zone 'Asia/Kolkata')::date as today
  ),
  owner_shop as (
    select p.id
    from public.shop_profiles p
    where p.id = p_shop_id
      and p.owner_id = (select auth.uid())
  ),
  daily as (
    select e.visit_day as day, count(*)::integer as visits
    from public.shop_scan_events e
    join owner_shop s on s.id = e.shop_id
    cross join settings cfg
    where e.visit_day >= cfg.today - (cfg.days - 1)
      and e.visit_day <= cfg.today
    group by e.visit_day
  ),
  calendar as (
    select generate_series(
      cfg.today - (cfg.days - 1),
      cfg.today,
      interval '1 day'
    )::date as day
    from settings cfg
  )
  select case
    when not exists (select 1 from owner_shop) then '{}'::jsonb
    else jsonb_build_object(
      'total', coalesce((select sum(d.visits) from daily d), 0),
      'today', coalesce((select d.visits from daily d cross join settings cfg where d.day = cfg.today), 0),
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

comment on column public.shop_scan_events.visitor_hash is
  'Daily HMAC fingerprint of a visitor IP; raw IP is never persisted.';
comment on column public.shop_scan_events.visit_day is
  'India-local calendar day used for approximate unique-visitor deduplication.';

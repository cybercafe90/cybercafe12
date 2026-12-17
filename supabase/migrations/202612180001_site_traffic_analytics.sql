-- BABA'S CYBER CAFE: privacy-conscious visitor analytics
-- Apply only after reviewing this migration and approving the production rollout.
create table if not exists public.site_traffic_events (
  id bigint generated always as identity primary key,
  visitor_id uuid not null,
  session_id uuid not null,
  page_path text not null check (char_length(page_path) between 1 and 240 and left(page_path, 1) = '/'),
  traffic_source text not null default 'direct'
    check (traffic_source in ('google','whatsapp','instagram','facebook','direct','referral','other')),
  created_at timestamptz not null default now()
);

create index if not exists site_traffic_events_created_at_idx
  on public.site_traffic_events (created_at desc);
create index if not exists site_traffic_events_visitor_created_idx
  on public.site_traffic_events (visitor_id, created_at desc);
create index if not exists site_traffic_events_path_created_idx
  on public.site_traffic_events (page_path, created_at desc);

create table if not exists public.site_active_sessions (
  session_id uuid primary key,
  visitor_id uuid not null,
  page_path text not null check (char_length(page_path) between 1 and 240 and left(page_path, 1) = '/'),
  traffic_source text not null default 'direct'
    check (traffic_source in ('google','whatsapp','instagram','facebook','direct','referral','other')),
  last_seen_at timestamptz not null default now()
);

create index if not exists site_active_sessions_last_seen_idx
  on public.site_active_sessions (last_seen_at desc);

alter table public.site_traffic_events enable row level security;
alter table public.site_active_sessions enable row level security;

-- No direct table policies: anonymous clients can only call the constrained
-- tracking RPC; only the existing owner role can read aggregated analytics.
drop policy if exists site_traffic_events_owner_read on public.site_traffic_events;
create policy site_traffic_events_owner_read
  on public.site_traffic_events for select to authenticated
  using ((select private.is_owner()));

drop policy if exists site_active_sessions_owner_read on public.site_active_sessions;
create policy site_active_sessions_owner_read
  on public.site_active_sessions for select to authenticated
  using ((select private.is_owner()));

create or replace function public.track_site_visit(
  p_visitor_id uuid,
  p_session_id uuid,
  p_page_path text,
  p_traffic_source text default 'direct',
  p_event_type text default 'pageview'
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_source text := lower(coalesce(p_traffic_source, 'direct'));
begin
  if p_visitor_id is null or p_session_id is null then
    raise exception 'Visitor and session identifiers are required';
  end if;
  if p_page_path is null or char_length(p_page_path) < 1
     or char_length(p_page_path) > 240 or left(p_page_path, 1) <> '/'
     or p_page_path ~* '(token|password|aadhaar|pan|mobile|phone|email|document|payment|utr)' then
    raise exception 'Invalid or sensitive page path';
  end if;
  if p_event_type not in ('pageview','heartbeat') then
    raise exception 'Unsupported event type';
  end if;
  if v_source not in ('google','whatsapp','instagram','facebook','direct','referral','other') then
    v_source := 'other';
  end if;

  -- Never count an authenticated owner/admin/agent session.
  if auth.uid() is not null and exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role in ('owner','admin','agent')
  ) then
    return jsonb_build_object('tracked', false, 'reason', 'staff');
  end if;

  if p_event_type = 'pageview' then
    -- Suppress rapid duplicate refreshes for the same browser session and path.
    if not exists (
      select 1 from public.site_traffic_events
      where session_id = p_session_id
        and page_path = p_page_path
        and created_at > v_now - interval '10 seconds'
    ) then
      insert into public.site_traffic_events
        (visitor_id, session_id, page_path, traffic_source, created_at)
      values (p_visitor_id, p_session_id, p_page_path, v_source, v_now);
    end if;
  end if;

  insert into public.site_active_sessions
    (session_id, visitor_id, page_path, traffic_source, last_seen_at)
  values (p_session_id, p_visitor_id, p_page_path, v_source, v_now)
  on conflict (session_id) do update set
    visitor_id = excluded.visitor_id,
    page_path = excluded.page_path,
    traffic_source = excluded.traffic_source,
    last_seen_at = excluded.last_seen_at;

  -- Opportunistic cleanup of abandoned presence rows.
  delete from public.site_active_sessions
  where last_seen_at < v_now - interval '2 hours';

  return jsonb_build_object('tracked', true);
end;
$$;

revoke all on function public.track_site_visit(uuid,uuid,text,text,text) from public;
grant execute on function public.track_site_visit(uuid,uuid,text,text,text) to anon, authenticated;

create or replace function public.admin_site_traffic_overview()
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null or not private.is_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'online_now', (select count(*) from public.site_active_sessions where last_seen_at > now() - interval '30 seconds'),
    'visitors_today', (select count(distinct visitor_id) from public.site_traffic_events where created_at >= date_trunc('day', now())),
    'pageviews_today', (select count(*) from public.site_traffic_events where created_at >= date_trunc('day', now())),
    'visitors_30d', (select count(distinct visitor_id) from public.site_traffic_events where created_at >= now() - interval '30 days'),
    'pageviews_30d', (select count(*) from public.site_traffic_events where created_at >= now() - interval '30 days'),
    'pageviews_recorded', (select count(*) from public.site_traffic_events),
    'top_pages', coalesce((
      select jsonb_agg(jsonb_build_object('path', page_path, 'views', views) order by views desc)
      from (
        select page_path, count(*)::int as views
        from public.site_traffic_events
        where created_at >= now() - interval '30 days'
        group by page_path order by views desc limit 8
      ) pages
    ), '[]'::jsonb),
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object('source', traffic_source, 'visits', visits) order by visits desc)
      from (
        select traffic_source, count(*)::int as visits
        from public.site_traffic_events
        where created_at >= now() - interval '30 days'
        group by traffic_source order by visits desc
      ) source_rows
    ), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', day::date, 'views', views) order by day)
      from (
        select d.day, count(e.id)::int as views
        from generate_series(date_trunc('day', now()) - interval '13 days',
                             date_trunc('day', now()), interval '1 day') d(day)
        left join public.site_traffic_events e
          on e.created_at >= d.day and e.created_at < d.day + interval '1 day'
        group by d.day order by d.day
      ) daily_rows
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.admin_site_traffic_overview() from public, anon;
grant execute on function public.admin_site_traffic_overview() to authenticated;

-- Run daily after confirming pg_cron is enabled in the target Supabase project:
-- select cron.schedule('purge-site-traffic-90d', '17 2 * * *',
--   $$delete from public.site_traffic_events where created_at < now() - interval '90 days'$$);
-- The dashboard labels all-time data as "recorded" because this table is intended
-- to have a 90-day retention policy once the scheduled cleanup is enabled.

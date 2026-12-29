create table if not exists public.print_shop_rate_limits (
  scope_hash text primary key check (scope_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 0),
  updated_at timestamptz not null default now()
);
create index if not exists print_shop_rate_limits_updated_idx on public.print_shop_rate_limits(updated_at);
alter table public.print_shop_rate_limits enable row level security;
revoke all on public.print_shop_rate_limits from anon,authenticated,public;
create or replace function public.consume_print_shop_rate_limit(
  p_scope_hash text,p_window_seconds integer,p_limit integer
) returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_count integer;
begin
  if p_scope_hash !~ '^[0-9a-f]{64}$' or p_window_seconds<1 or p_window_seconds>86400 or p_limit<1 or p_limit>1000 then
    raise exception 'Invalid rate limit parameters';
  end if;
  delete from public.print_shop_rate_limits where updated_at < now()-interval '7 days';
  insert into public.print_shop_rate_limits(scope_hash,window_started_at,request_count,updated_at)
  values(p_scope_hash,now(),1,now())
  on conflict(scope_hash) do update set
    request_count=case when public.print_shop_rate_limits.window_started_at <= now()-make_interval(secs=>p_window_seconds) then 1 else public.print_shop_rate_limits.request_count+1 end,
    window_started_at=case when public.print_shop_rate_limits.window_started_at <= now()-make_interval(secs=>p_window_seconds) then now() else public.print_shop_rate_limits.window_started_at end,
    updated_at=now()
  returning request_count into v_count;
  return v_count<=p_limit;
end $$;
revoke all on function public.consume_print_shop_rate_limit(text,integer,integer) from public,anon,authenticated;
grant execute on function public.consume_print_shop_rate_limit(text,integer,integer) to service_role;

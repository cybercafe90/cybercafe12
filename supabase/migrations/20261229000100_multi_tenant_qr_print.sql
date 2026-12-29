-- Multi-tenant QR printing. Deliberately namespaced to preserve the existing Smart Shop QR
-- subscriptions and legacy print history. Customer print payments are counter-only.
create extension if not exists pgcrypto;
create table if not exists public.print_shops (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and length(slug) between 3 and 70 and slug <> 'admin'),
  name text not null check (length(trim(name)) between 2 and 120),
  owner_id uuid not null references auth.users(id) on delete restrict,
  phone text not null check (phone ~ '^\+?[0-9]{10,15}$'),
  bw_rate numeric(10,2) not null default 2 check (bw_rate between 0 and 1000),
  color_rate numeric(10,2) not null default 10 check (color_rate between 0 and 1000),
  duplex_discount numeric(10,2) not null default 0 check (duplex_discount between 0 and 1000),
  auto_print_mode boolean not null default false,
  plan_tier text not null default '199' check (plan_tier in ('199','499','999','1999')),
  subscription_status text not null default 'trial' check (subscription_status in ('active','expired','trial')),
  subscription_ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists print_shops_owner_idx on public.print_shops(owner_id);
create index if not exists print_shops_public_slug_idx on public.print_shops(slug) where is_active;
create table if not exists public.print_shop_subscriptions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.print_shops(id) on delete restrict,
  plan_tier text not null check (plan_tier in ('199','499','999','1999')),
  amount_inr numeric(10,2) not null check (amount_inr in (199,499,999,1999)),
  razorpay_order_id text not null unique,
  razorpay_payment_id text unique,
  status text not null default 'created' check (status in ('created','paid','failed')),
  period_start timestamptz,
  period_end timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists print_shop_subscriptions_shop_idx on public.print_shop_subscriptions(shop_id,created_at desc);
create table if not exists public.print_shop_jobs (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.print_shops(id) on delete restrict,
  token_number integer not null check (token_number > 0),
  token_day date not null default (now() at time zone 'Asia/Kolkata')::date,
  tracking_hash text not null,
  file_name text not null check (length(file_name) between 1 and 255),
  file_path text not null unique,
  file_size_bytes bigint not null check (file_size_bytes between 1 and 26214400),
  page_count integer not null check (page_count between 1 and 1000),
  copies integer not null default 1 check (copies between 1 and 100),
  color_mode text not null check (color_mode in ('bw','color')),
  sides text not null check (sides in ('single','duplex')),
  estimated_amount numeric(10,2) not null check (estimated_amount between 0 and 100000),
  status text not null default 'pending' check (status in ('pending','printing','printed','rejected','deleted')),
  created_at timestamptz not null default now(),
  printed_at timestamptz,
  file_deleted_at timestamptz,
  unique(shop_id,token_day,token_number)
);
create index if not exists print_shop_jobs_queue_idx on public.print_shop_jobs(shop_id,status,created_at);
create index if not exists print_shop_jobs_created_idx on public.print_shop_jobs(created_at);
create table if not exists public.print_shop_daily_counters (
  shop_id uuid not null references public.print_shops(id) on delete cascade,
  token_day date not null,
  last_token integer not null default 0,
  primary key(shop_id,token_day)
);
alter table public.print_shops enable row level security;
alter table public.print_shop_subscriptions enable row level security;
alter table public.print_shop_jobs enable row level security;
alter table public.print_shop_daily_counters enable row level security;
drop policy if exists print_shops_owner_select on public.print_shops;
create policy print_shops_owner_select on public.print_shops for select to authenticated using(owner_id=(select auth.uid()));
drop policy if exists print_shops_owner_update on public.print_shops;
create policy print_shops_owner_update on public.print_shops for update to authenticated
using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
drop policy if exists print_shops_admin_all on public.print_shops;
create policy print_shops_admin_all on public.print_shops for all to authenticated
using(exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='owner'))
with check(exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='owner'));
drop policy if exists print_shop_jobs_owner_select on public.print_shop_jobs;
create policy print_shop_jobs_owner_select on public.print_shop_jobs for select to authenticated
using(exists(select 1 from public.print_shops s where s.id=shop_id and s.owner_id=(select auth.uid())));
drop policy if exists print_shop_jobs_owner_update on public.print_shop_jobs;
create policy print_shop_jobs_owner_update on public.print_shop_jobs for update to authenticated
using(exists(select 1 from public.print_shops s where s.id=shop_id and s.owner_id=(select auth.uid())))
with check(exists(select 1 from public.print_shops s where s.id=shop_id and s.owner_id=(select auth.uid())));
drop policy if exists print_shop_jobs_admin_all on public.print_shop_jobs;
create policy print_shop_jobs_admin_all on public.print_shop_jobs for all to authenticated
using(exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='owner'))
with check(exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='owner'));
drop policy if exists print_shop_sub_owner_select on public.print_shop_subscriptions;
create policy print_shop_sub_owner_select on public.print_shop_subscriptions for select to authenticated
using(exists(select 1 from public.print_shops s where s.id=shop_id and s.owner_id=(select auth.uid())));
drop policy if exists print_shop_sub_admin_all on public.print_shop_subscriptions;
create policy print_shop_sub_admin_all on public.print_shop_subscriptions for all to authenticated
using(exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='owner'))
with check(exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='owner'));
create or replace function public.next_print_shop_token(p_shop_id uuid,p_day date)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare v_token integer;
begin
  insert into public.print_shop_daily_counters(shop_id,token_day,last_token)
  values(p_shop_id,p_day,1)
  on conflict(shop_id,token_day) do update set last_token=public.print_shop_daily_counters.last_token+1
  returning last_token into v_token;
  return v_token;
end $$;
revoke all on function public.next_print_shop_token(uuid,date) from public,anon,authenticated;
grant execute on function public.next_print_shop_token(uuid,date) to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('print-files','print-files',false,26214400,array['application/pdf','image/jpeg','image/png','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict(id) do update set public=false,file_size_limit=26214400,allowed_mime_types=excluded.allowed_mime_types;
create or replace function public.can_accept_print_shop_upload(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path=public,pg_temp
as $$
  select exists(
    select 1 from public.print_shops s
    where s.id=p_shop_id
      and s.is_active
      and s.subscription_status in ('active','trial')
      and (s.subscription_ends_at is null or s.subscription_ends_at>now())
  );
$$;
revoke all on function public.can_accept_print_shop_upload(uuid) from public,authenticated;
grant execute on function public.can_accept_print_shop_upload(uuid) to anon,authenticated;
drop policy if exists print_files_customer_upload_active_shop on storage.objects;
create policy print_files_customer_upload_active_shop on storage.objects for insert to anon,authenticated
with check(bucket_id='print-files' and public.can_accept_print_shop_upload(
  case when split_part(name,'/',1) ~* '^[0-9a-f-]{36}$'
    then split_part(name,'/',1)::uuid else null end
));
create or replace function public.can_access_print_shop_file(p_object_name text)
returns boolean
language sql
stable
security definer
set search_path=public,pg_temp
as $$
  select exists(
    select 1 from public.print_shops s
    where s.id::text=split_part(p_object_name,'/',1)
      and s.owner_id=(select auth.uid())
  );
$$;
revoke all on function public.can_access_print_shop_file(text) from public,anon;
grant execute on function public.can_access_print_shop_file(text) to authenticated;
drop policy if exists print_files_owner_read on storage.objects;
create policy print_files_owner_read on storage.objects for select to authenticated
using(bucket_id='print-files' and public.can_access_print_shop_file(name));
drop policy if exists print_files_owner_delete on storage.objects;
create policy print_files_owner_delete on storage.objects for delete to authenticated
using(bucket_id='print-files' and public.can_access_print_shop_file(name));
drop policy if exists print_files_admin_all on storage.objects;
create policy print_files_admin_all on storage.objects for all to authenticated
using(bucket_id='print-files' and exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='owner'))
with check(bucket_id='print-files' and exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='owner'));
do $$ begin
  alter publication supabase_realtime add table public.print_shop_jobs;
exception when duplicate_object then null;
end $$;

create or replace function public.activate_print_shop_subscription(
  p_order_id text,p_payment_id text,p_amount_inr numeric
) returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_sub public.print_shop_subscriptions%rowtype; v_start timestamptz; v_end timestamptz;
begin
  select * into v_sub from public.print_shop_subscriptions
  where razorpay_order_id=p_order_id for update;
  if not found then return false; end if;
  if v_sub.status='paid' then return v_sub.razorpay_payment_id=p_payment_id; end if;
  if v_sub.status<>'created' or v_sub.amount_inr<>p_amount_inr or v_sub.plan_tier not in ('199','499','999','1999') then return false; end if;
  select greatest(coalesce(subscription_ends_at,now()),now()) into v_start
  from public.print_shops where id=v_sub.shop_id for update;
  v_end:=v_start+interval '30 days';
  update public.print_shop_subscriptions set status='paid',razorpay_payment_id=p_payment_id,period_start=v_start,period_end=v_end where id=v_sub.id;
  update public.print_shops set plan_tier=v_sub.plan_tier,subscription_status='active',subscription_ends_at=v_end,updated_at=now() where id=v_sub.shop_id;
  return true;
end $$;
revoke all on function public.activate_print_shop_subscription(text,text,numeric) from public,anon,authenticated;
grant execute on function public.activate_print_shop_subscription(text,text,numeric) to service_role;

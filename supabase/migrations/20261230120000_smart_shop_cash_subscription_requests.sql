-- Smart Shop QR: cash subscription requests for new shop registrations.
-- Existing demo shops and their current entitlements are not modified.
create table if not exists public.shop_cash_payment_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  shop_id uuid not null references public.shop_profiles(id) on delete cascade,
  plan_code text not null references public.shop_plans(code),
  amount_paise integer not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  status text not null default 'pending' check (status in ('pending','paid','rejected','cancelled')),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  confirmed_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create unique index if not exists shop_cash_payment_one_pending_per_shop
  on public.shop_cash_payment_requests(shop_id) where status = 'pending';
create index if not exists shop_cash_payment_owner_created_idx
  on public.shop_cash_payment_requests(owner_id, created_at desc);
create index if not exists shop_cash_payment_status_created_idx
  on public.shop_cash_payment_requests(status, created_at desc);

alter table public.shop_cash_payment_requests enable row level security;
revoke all on table public.shop_cash_payment_requests from public, anon, authenticated;
grant select on table public.shop_cash_payment_requests to authenticated;
drop policy if exists shop_cash_payment_owner_or_admin_read on public.shop_cash_payment_requests;
create policy shop_cash_payment_owner_or_admin_read
  on public.shop_cash_payment_requests for select to authenticated
  using (owner_id = (select auth.uid()) or (select private.is_owner()));

create or replace function public.request_shop_cash_payment(p_shop_id uuid, p_plan_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_shop public.shop_profiles%rowtype;
  v_plan public.shop_plans%rowtype;
  v_request public.shop_cash_payment_requests%rowtype;
begin
  if auth.uid() is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  select * into v_shop from public.shop_profiles
   where id = p_shop_id and owner_id = auth.uid() for update;
  if not found then raise exception 'shop_not_found' using errcode = 'P0002'; end if;
  if v_shop.status <> 'pending_payment' or v_shop.plan_code <> 'free' then
    raise exception 'cash_request_only_for_new_pending_registration' using errcode = '23514';
  end if;
  select * into v_plan from public.shop_plans
   where code = p_plan_code and is_active = true and code in ('basic','starter','pro','business');
  if not found or v_plan.duration_days is null or v_plan.duration_days < 1 or v_plan.price_paise <= 0 then
    raise exception 'plan_unavailable' using errcode = '22023';
  end if;

  select * into v_request from public.shop_cash_payment_requests
   where shop_id = p_shop_id and status = 'pending' for update;
  if found then
    if v_request.plan_code <> p_plan_code then
      update public.shop_cash_payment_requests
       set status = 'cancelled', updated_at = pg_catalog.now()
       where id = v_request.id and status = 'pending';
    else
      return pg_catalog.jsonb_build_object('requested', true, 'request_id', v_request.id,
        'status', v_request.status, 'amount_paise', v_request.amount_paise, 'plan_code', v_request.plan_code);
    end if;
  end if;

  insert into public.shop_cash_payment_requests(owner_id, shop_id, plan_code, amount_paise)
  values (auth.uid(), p_shop_id, p_plan_code, v_plan.price_paise)
  returning * into v_request;

  insert into public.shop_audit_logs(shop_id, actor_id, action, details)
  values (p_shop_id, auth.uid(), 'cash_payment_requested',
    pg_catalog.jsonb_build_object('request_id', v_request.id, 'plan_code', p_plan_code, 'amount_paise', v_plan.price_paise));

  return pg_catalog.jsonb_build_object('requested', true, 'request_id', v_request.id,
    'status', v_request.status, 'amount_paise', v_request.amount_paise, 'plan_code', v_request.plan_code);
end;
$function$;

create or replace function public.admin_confirm_shop_cash_payment(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_request public.shop_cash_payment_requests%rowtype;
  v_plan public.shop_plans%rowtype;
  v_start timestamptz;
  v_end timestamptz;
begin
  if not private.is_owner() then
    raise exception 'owner_role_required' using errcode = '42501';
  end if;

  select * into v_request from public.shop_cash_payment_requests
   where id = p_request_id for update;
  if not found then raise exception 'cash_request_not_found' using errcode = 'P0002'; end if;
  if v_request.status = 'paid' then
    return pg_catalog.jsonb_build_object('activated', true, 'duplicate', true, 'shop_id', v_request.shop_id);
  end if;
  if v_request.status <> 'pending' then
    raise exception 'cash_request_is_not_pending' using errcode = '23514';
  end if;

  select * into v_plan from public.shop_plans
   where code = v_request.plan_code and is_active = true;
  if not found or v_plan.duration_days is null or v_plan.duration_days < 1
     or v_plan.price_paise <> v_request.amount_paise then
    raise exception 'plan_or_amount_changed_review_request' using errcode = '23514';
  end if;

  perform 1 from public.shop_profiles where id = v_request.shop_id for update;
  if not found then raise exception 'shop_not_found' using errcode = 'P0002'; end if;

  v_start := pg_catalog.now();
  v_end := v_start + pg_catalog.make_interval(days => v_plan.duration_days);

  update public.shop_cash_payment_requests
   set status = 'paid', confirmed_at = pg_catalog.now(), confirmed_by = auth.uid(), updated_at = pg_catalog.now()
   where id = v_request.id and status = 'pending';

  insert into public.shop_subscriptions
    (shop_id, plan_code, amount_paise, status, provider, starts_at, ends_at)
  values (v_request.shop_id, v_request.plan_code, v_request.amount_paise, 'active', 'cash', v_start, v_end);

  update public.shop_profiles
   set plan_code = v_request.plan_code, plan_expires_at = v_end,
       status = 'active', is_published = true, updated_at = pg_catalog.now()
   where id = v_request.shop_id;

  insert into public.shop_audit_logs(shop_id, actor_id, action, details)
  values (v_request.shop_id, auth.uid(), 'cash_payment_confirmed',
    pg_catalog.jsonb_build_object('request_id', v_request.id, 'plan_code', v_request.plan_code,
      'amount_paise', v_request.amount_paise, 'subscription_ends_at', v_end));

  return pg_catalog.jsonb_build_object('activated', true, 'duplicate', false, 'shop_id', v_request.shop_id);
end;
$function$;

revoke all on function public.request_shop_cash_payment(uuid, text) from public, anon;
grant execute on function public.request_shop_cash_payment(uuid, text) to authenticated;
revoke all on function public.admin_confirm_shop_cash_payment(uuid) from public, anon, authenticated;
grant execute on function public.admin_confirm_shop_cash_payment(uuid) to authenticated;

comment on table public.shop_cash_payment_requests is
  'Cash subscription requests for new Smart Shop registrations. Shops remain unpublished until owner confirms cash receipt.';

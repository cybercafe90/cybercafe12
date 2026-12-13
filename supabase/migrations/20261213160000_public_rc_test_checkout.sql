-- One public RC PDF test checkout at INR 1, expiring 30 minutes after migration.
-- The reservation is atomic; the gateway remains the only caller via service_role.
create table if not exists public.instant_api_test_promotions (
  id smallint primary key check (id = 1),
  service_slug text not null references public.instant_api_services(slug),
  promo_price numeric(10,2) not null check (promo_price >= 1),
  max_orders integer not null check (max_orders > 0),
  reserved_orders integer not null default 0 check (reserved_orders >= 0),
  enabled boolean not null default true,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.instant_api_test_promotions enable row level security;
revoke all on public.instant_api_test_promotions from anon, authenticated;
grant all on public.instant_api_test_promotions to service_role;

insert into public.instant_api_test_promotions
  (id, service_slug, promo_price, max_orders, reserved_orders, enabled, expires_at)
values
  (1, 'vehicle-rc-pdf', 1.00, 1, 0, true, now() + interval '30 minutes')
on conflict (id) do update set
  service_slug = excluded.service_slug,
  promo_price = excluded.promo_price,
  max_orders = excluded.max_orders,
  reserved_orders = 0,
  enabled = true,
  expires_at = excluded.expires_at;

update public.instant_api_services
set customer_price = 1.00, updated_at = now()
where slug = 'vehicle-rc-pdf';

create or replace function public.reserve_public_rc_test_promo()
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare v_price numeric;
begin
  update public.instant_api_test_promotions
  set reserved_orders = reserved_orders + 1
  where id = 1 and service_slug = 'vehicle-rc-pdf'
    and enabled = true and expires_at > now()
    and reserved_orders < max_orders
  returning promo_price into v_price;
  return v_price;
end;
$$;

create or replace function public.release_public_rc_test_promo()
returns void
language sql
security definer
set search_path = public
as $$
  update public.instant_api_test_promotions
  set reserved_orders = greatest(0, reserved_orders - 1)
  where id = 1 and enabled = true and expires_at > now();
$$;

create or replace function public.close_public_rc_test_promo()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.instant_api_test_promotions set enabled = false where id = 1;
  update public.instant_api_services set customer_price = 87.00, updated_at = now()
  where slug = 'vehicle-rc-pdf';
end;
$$;

create or replace function public.expire_public_rc_test_promo()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.instant_api_test_promotions
  set enabled = false
  where id = 1 and enabled = true and expires_at <= now();
  if exists (select 1 from public.instant_api_test_promotions where id = 1 and enabled = false) then
    update public.instant_api_services set customer_price = 87.00, updated_at = now()
    where slug = 'vehicle-rc-pdf' and customer_price = 1.00;
  end if;
end;
$$;

revoke all on function public.reserve_public_rc_test_promo() from public, anon, authenticated;
revoke all on function public.release_public_rc_test_promo() from public, anon, authenticated;
revoke all on function public.close_public_rc_test_promo() from public, anon, authenticated;
revoke all on function public.expire_public_rc_test_promo() from public, anon, authenticated;
grant execute on function public.reserve_public_rc_test_promo() to service_role;
grant execute on function public.release_public_rc_test_promo() to service_role;
grant execute on function public.close_public_rc_test_promo() to service_role;
grant execute on function public.expire_public_rc_test_promo() to service_role;

-- Smart Shop QR Admin Control Centre: owner-managed servicing work queue.
-- This migration is intentionally committed for review only; it is not applied to production by this branch.
create table if not exists public.shop_service_requests (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shop_profiles(id) on delete cascade,
  subject text not null check (char_length(trim(subject)) between 3 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  status text not null default 'open' check (status in ('open','in_progress','completed','cancelled')),
  priority text not null default 'normal' check (priority in ('normal','high','urgent')),
  assigned_to uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shop_service_requests_status_created_idx
  on public.shop_service_requests(status, created_at desc);
create index if not exists shop_service_requests_shop_created_idx
  on public.shop_service_requests(shop_id, created_at desc);
alter table public.shop_service_requests enable row level security;
drop policy if exists shop_service_requests_owner_manage on public.shop_service_requests;
drop policy if exists shop_service_requests_admin_manage on public.shop_service_requests;
drop policy if exists shop_service_requests_customer_read on public.shop_service_requests;
drop policy if exists shop_service_requests_customer_create on public.shop_service_requests;

-- Administrators can review and update every request.
create policy shop_service_requests_admin_manage
  on public.shop_service_requests for all to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

-- A shop owner can see only requests attached to their own shop.
create policy shop_service_requests_customer_read
  on public.shop_service_requests for select to authenticated
  using (exists (
    select 1 from public.shop_profiles p
    where p.id = shop_id and p.owner_id = (select auth.uid())
  ));

-- A shop owner can submit requests for their own shop, but cannot edit status or assignments.
create policy shop_service_requests_customer_create
  on public.shop_service_requests for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and status = 'open'
    and priority = 'normal'
    and assigned_to is null
    and due_at is null
    and exists (
      select 1 from public.shop_profiles p
      where p.id = shop_id and p.owner_id = (select auth.uid())
    )
  );

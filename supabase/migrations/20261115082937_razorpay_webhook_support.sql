alter table public.payment_orders
  add column if not exists payment_provider text,
  add column if not exists razorpay_order_id text,
  add column if not exists razorpay_payment_id text,
  add column if not exists razorpay_signature_verified_at timestamptz;

create unique index if not exists payment_orders_razorpay_order_id_key
  on public.payment_orders (razorpay_order_id)
  where razorpay_order_id is not null;

create unique index if not exists payment_orders_razorpay_payment_id_key
  on public.payment_orders (razorpay_payment_id)
  where razorpay_payment_id is not null;

alter table public.payment_orders drop constraint if exists payment_orders_check;
alter table public.payment_orders
  add constraint payment_orders_paid_reference_check
  check (
    (status = 'paid') =
    (((utr is not null) or (razorpay_payment_id is not null)) and (paid_at is not null))
  );

create table if not exists public.razorpay_webhook_events (
  id uuid primary key default gen_random_uuid(),
  event_id text not null unique,
  event_type text not null,
  payment_id uuid references public.payment_orders(id) on delete set null,
  processed boolean not null default false,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
);

alter table public.razorpay_webhook_events enable row level security;
revoke all on public.razorpay_webhook_events from anon, authenticated;

create table if not exists public.insurance_quote_requests (
    id uuid primary key default gen_random_uuid(),
    tracking_id text not null unique,
    customer_name text not null,
    mobile text not null,
    email text not null,
    vehicle_type text not null check (vehicle_type in ('two_wheeler','private_car','commercial_vehicle')),
    registration_number text,
    make_model text not null,
    variant text,
    registration_year integer not null check (registration_year between 1980 and 2100),
    fuel_type text not null check (fuel_type in ('petrol','diesel','cng','electric','other')),
    policy_type text not null check (policy_type in ('third_party','comprehensive','standalone_od','renewal')),
    previous_insurer text,
    policy_expiry date,
    claims_last_year boolean not null default false,
    customer_notes text,
    status text not null default 'received' check (status in ('received','partner_review','quotes_ready','customer_contacted','payment_pending','issued','closed')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  );
  create index if not exists insurance_quote_requests_created_at_idx on public.insurance_quote_requests (created_at desc);
  create index if not exists insurance_quote_requests_status_idx on public.insurance_quote_requests (status, created_at desc);
  alter table public.insurance_quote_requests enable row level security;
  revoke all on table public.insurance_quote_requests from anon, authenticated;
  grant all on table public.insurance_quote_requests to service_role;

create table if not exists public.insurance_quotes (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.insurance_quote_requests(id) on delete cascade,
  insurer_name text not null check (char_length(insurer_name) between 2 and 120),
  product_name text not null check (char_length(product_name) between 2 and 160),
  policy_type text not null check (policy_type in ('third_party','comprehensive','standalone_od','bundled')),
  premium numeric(12,2) not null check (premium > 0 and premium <= 10000000),
  idv numeric(12,2) check (idv is null or idv >= 0),
  cover_summary text not null check (char_length(cover_summary) <= 1600),
  add_ons text[] not null default '{}',
  exclusions text[] not null default '{}',
  payment_url text,
  valid_until timestamptz,
  is_available boolean not null default true,
  created_at timestamptz not null default now()
 );
 create index if not exists insurance_quotes_request_idx on public.insurance_quotes (request_id, created_at desc);
 alter table public.insurance_quotes enable row level security;
 revoke all on table public.insurance_quotes from anon, authenticated;
 grant all on table public.insurance_quotes to service_role;

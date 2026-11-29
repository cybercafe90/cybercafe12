create table if not exists public.grievances (
  id uuid primary key default gen_random_uuid(),
  reference_id text not null unique,
  full_name text not null check (char_length(full_name) between 2 and 120),
  mobile text not null,
  email text not null,
  subject text not null check (char_length(subject) between 4 and 160),
  description text not null check (char_length(description) between 20 and 4000),
  status text not null default 'Received' check (status in ('Received','Under Review','More Information Required','Resolved','Closed')),
  customer_reply text,
  consent_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.grievance_history (
  id uuid primary key default gen_random_uuid(),
  grievance_id uuid not null references public.grievances(id) on delete cascade,
  status text not null,
  public_remark text,
  internal_remark text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists grievances_reference_idx on public.grievances(reference_id);
create index if not exists grievances_created_idx on public.grievances(created_at desc);
create index if not exists grievance_history_grievance_idx on public.grievance_history(grievance_id, created_at desc);
alter table public.grievances enable row level security;
alter table public.grievance_history enable row level security;
revoke all on public.grievances from anon, authenticated;
revoke all on public.grievance_history from anon, authenticated;

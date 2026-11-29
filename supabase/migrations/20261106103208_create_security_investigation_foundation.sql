create table if not exists public.security_events (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  received_at timestamptz not null default now(),
  source text not null check (source in ('cloudflare','supabase_auth','supabase_database','supabase_storage','application','manual')),
  event_type text not null,
  severity text not null default 'info' check (severity in ('info','low','medium','high','critical')),
  status text not null default 'new' check (status in ('new','investigating','contained','resolved','false_positive')),
  source_ip inet,
  route text,
  actor_reference text,
  customer_reference text,
  summary text not null,
  details jsonb not null default '{}'::jsonb,
  correlation_id text,
  created_at timestamptz not null default now()
);

create index if not exists security_events_occurred_at_idx on public.security_events (occurred_at desc);
create index if not exists security_events_severity_status_idx on public.security_events (severity, status, occurred_at desc);
create index if not exists security_events_source_type_idx on public.security_events (source, event_type, occurred_at desc);
create index if not exists security_events_source_ip_idx on public.security_events (source_ip, occurred_at desc) where source_ip is not null;

create table if not exists public.security_actions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.security_events(id) on delete set null,
  action_type text not null check (action_type in ('managed_challenge','temporary_ip_block','release_ip','mark_investigating','mark_resolved','false_positive')),
  target_ip inet,
  provider text not null default 'cloudflare',
  provider_rule_id text,
  reason text not null,
  expires_at timestamptz,
  status text not null default 'pending' check (status in ('pending','applied','failed','expired','released')),
  performed_by uuid,
  performed_at timestamptz not null default now(),
  result jsonb not null default '{}'::jsonb
);

create index if not exists security_actions_status_expiry_idx on public.security_actions (status, expires_at);
create index if not exists security_actions_target_ip_idx on public.security_actions (target_ip, performed_at desc) where target_ip is not null;

create table if not exists public.security_investigators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  permissions text[] not null default array['view_events','investigate']::text[],
  granted_by uuid references auth.users(id),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);

alter table public.security_events enable row level security;
alter table public.security_actions enable row level security;
alter table public.security_investigators enable row level security;

revoke all on public.security_events from anon, authenticated;
revoke all on public.security_actions from anon, authenticated;
revoke all on public.security_investigators from anon, authenticated;
grant all on public.security_events to service_role;
grant all on public.security_actions to service_role;
grant all on public.security_investigators to service_role;

comment on table public.security_events is 'Restricted security telemetry. Access only through verified backend authorization; do not store raw customer documents or unnecessary personal data.';
comment on table public.security_actions is 'Audited Cloudflare mitigation actions with expiry and provider result.';
comment on table public.security_investigators is 'Owner-managed investigator access grants; no public self-registration.';

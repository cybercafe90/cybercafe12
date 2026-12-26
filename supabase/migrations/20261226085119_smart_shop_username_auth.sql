-- Smart Shop QR: private username-to-auth mapping and welcome-email state.
-- Credentials are never stored in this table or sent to email.
create table if not exists public.smart_shop_usernames (
  username text primary key
    check (username ~ '^[a-z0-9_]{3,24}$'),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  welcome_email_status text not null default 'pending'
    check (welcome_email_status in ('pending', 'sending', 'sent', 'failed')),
  welcome_email_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.smart_shop_usernames enable row level security;
revoke all on table public.smart_shop_usernames from public, anon, authenticated;
grant all on table public.smart_shop_usernames to service_role;

comment on table public.smart_shop_usernames is
  'Server-only username mapping for Smart Shop QR authentication. Never expose to anon/authenticated clients.';
comment on column public.smart_shop_usernames.welcome_email_status is
  'Tracks the non-secret welcome email. Passwords are never stored or emailed.';

create index if not exists smart_shop_usernames_user_id_idx
  on public.smart_shop_usernames(user_id);

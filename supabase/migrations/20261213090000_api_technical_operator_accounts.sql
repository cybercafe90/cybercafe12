begin;

create table if not exists public.api_technical_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  access_role text not null default 'developer'
    check (access_role in ('api_admin', 'developer', 'support_operator')),
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.api_technical_users enable row level security;
revoke all on public.api_technical_users from anon, authenticated;
grant select on public.api_technical_users to authenticated;

create policy api_technical_users_read_self_or_owner
  on public.api_technical_users for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_owner()));

create policy api_technical_users_owner_manage
  on public.api_technical_users for all to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

create or replace function private.is_api_technical_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.api_technical_users u
    where u.user_id = (select auth.uid()) and u.is_active = true
  );
$function$;

revoke all on function private.is_api_technical_user() from public, anon, authenticated;
grant execute on function private.is_api_technical_user() to authenticated;

comment on table public.api_technical_users is
  'Restricted API technical operator accounts. Invitations and role changes are performed only by the owner-authenticated Edge Function.';
commit;

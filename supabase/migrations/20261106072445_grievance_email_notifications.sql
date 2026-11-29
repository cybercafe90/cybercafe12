create table if not exists public.grievance_email_notifications (
 id uuid primary key default gen_random_uuid(),
 grievance_id uuid references public.grievances(id) on delete set null,
 recipient_email text not null,
 notification_type text not null check(notification_type in ('customer_confirmation','business_alert','status_update')),
 status text not null check(status in ('sent','failed','not_configured')),
 provider_id text,
 error_message text,
 created_at timestamptz not null default now()
);
alter table public.grievance_email_notifications enable row level security;
revoke all on public.grievance_email_notifications from anon, authenticated;
create index if not exists grievance_email_notifications_created_idx on public.grievance_email_notifications(created_at desc);

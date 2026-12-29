-- Extend the existing print queue schema for Windows spooler hand-off.
-- "sent_to_printer" means Windows accepted the job; staff must still verify paper output.
alter table public.print_jobs
  add column if not exists spooler_submitted_at timestamptz;

alter table public.print_jobs
  drop constraint if exists print_jobs_status_check;

alter table public.print_jobs
  add constraint print_jobs_status_check
  check (status in ('awaiting_payment','queued','printing','sent_to_printer','completed','failed','cancelled'));

create index if not exists print_jobs_agent_queue_idx
  on public.print_jobs(agent_id, status, updated_at desc);

create or replace function public.claim_print_job_for_agent(p_agent_id uuid)
returns table (
  id uuid,
  job_number text,
  storage_path text,
  file_name text,
  copies integer,
  color_mode text,
  paper_size text,
  page_count integer
)
language sql
security invoker
set search_path = public, pg_temp
as $$
  with candidate as (
    select j.id
    from public.print_jobs as j
    where j.status = 'queued'
      and j.payment_status = 'paid'
      and coalesce(j.order_details ->> 'sides', 'single') <> 'manual-duplex'
    order by j.created_at asc
    limit 1
    for update skip locked
  )
  update public.print_jobs as j
  set status = 'printing',
      agent_id = p_agent_id,
      print_started_at = now(),
      updated_at = now()
  from candidate
  where j.id = candidate.id
  returning j.id, j.job_number, j.storage_path, j.file_name, j.copies,
            j.color_mode, j.paper_size, j.page_count;
$$;

revoke all on function public.claim_print_job_for_agent(uuid) from public, anon, authenticated;
grant execute on function public.claim_print_job_for_agent(uuid) to service_role;

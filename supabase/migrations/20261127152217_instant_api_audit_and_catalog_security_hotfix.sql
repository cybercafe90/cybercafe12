begin;
grant select on table public.admin_audit_logs to authenticated;
drop view if exists public.instant_api_service_catalog;
commit;

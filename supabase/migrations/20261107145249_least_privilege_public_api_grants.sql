begin;
revoke all privileges on all tables in schema public from public, anon, authenticated;
revoke all privileges on all sequences in schema public from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select on table public.service_categories, public.services, public.website_settings to anon, authenticated;
grant select, insert, update, delete on table public.service_categories, public.services to authenticated;
grant select on table public.user_roles to authenticated;
grant insert on table public.application_documents to authenticated;
grant execute on function public.is_owner() to authenticated;

alter default privileges for role postgres in schema public revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;
commit;

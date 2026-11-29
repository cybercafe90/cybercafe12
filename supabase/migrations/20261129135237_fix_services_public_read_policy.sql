-- Keep anonymous public reads independent from the private owner helper.
-- The former combined policy invoked private.is_owner() for anon requests,
-- but anon intentionally has no USAGE/EXECUTE on the private schema.
drop policy if exists services_read_active_or_owner on public.services;

create policy services_public_read_active
on public.services
for select
to anon
using (is_active = true);

create policy services_authenticated_read_active_or_owner
on public.services
for select
to authenticated
using (is_active = true or (select private.is_owner()));

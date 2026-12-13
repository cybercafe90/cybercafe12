begin;

-- Revoke the retired operator grant records and remove their private lookup helper.
drop function if exists private.is_api_technical_user();
drop table if exists public.api_technical_users;

commit;

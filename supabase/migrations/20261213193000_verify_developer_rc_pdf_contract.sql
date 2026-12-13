-- Record the owner-supplied Developer API RC PDF contract and provider cost.
-- Keep the service disabled until a provider-approved synthetic live test and
-- owner authorization review are complete.
begin;

update public.instant_api_services
set provider_name = 'Developer API',
    endpoint_url = 'https://dip.salmacyber.shop/api/v1/rc_pdf.php',
    http_method = 'GET',
    api_key_secret_name = 'DEVLOPER_API_KEY',
    provider_cost = 7.00,
    is_enabled = false,
    authorization_verified = false,
    updated_at = now()
where slug = 'vehicle-rc-pdf';

commit;

begin;

-- The DEVLOPER RC endpoint URL is known, but its method, parameters,
-- authentication placement and PDF response contract are not yet verified.
-- Keep the row unavailable and do not carry over the previous SMM cost quote.
update public.instant_api_services
set provider_name = 'DEVLOPER API',
    endpoint_url = 'https://dip.salmacyber.shop/api/v1/rc_pdf.php',
    api_key_secret_name = 'DEVLOPER_API_KEY',
    provider_cost = null,
    is_enabled = false,
    authorization_verified = false
where slug = 'vehicle-rc-pdf';

commit;

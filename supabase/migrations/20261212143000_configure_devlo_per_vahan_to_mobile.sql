begin;

-- Configure the already-catalogued Vahan-to-Mobile service for the verified
-- DEVLOPER contract. Keep it unavailable until authorization/privacy review.
update public.instant_api_services
set provider_name = 'DEVLOPER API',
    endpoint_url = 'https://dip.salmacyber.shop/api/v1/vahan_to_mobile.php',
    http_method = 'GET',
    api_key_secret_name = 'DEVLOPER_API_KEY',
    provider_cost = 6,
    is_enabled = false,
    authorization_verified = false
where slug = 'vahan-to-mobile';

commit;

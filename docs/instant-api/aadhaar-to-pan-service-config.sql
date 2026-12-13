-- Draft only. Apply only after owner approval and provider/privacy verification.
-- Updates the existing Aadhaar-to-PAN service row; does not alter its ₹50 customer price.
-- Disabled and authorization_unverified by design.
begin;
update public.instant_api_services
set provider_name = 'Developer API',
    endpoint_url = 'https://dip.salmacyber.shop/api/v1/aadhaar_to_pan.php',
    http_method = 'POST',
    api_key_secret_name = 'DEVLOPER_API_KEY',
    provider_cost = 3.50,
    is_enabled = false,
    authorization_verified = false
where slug = 'aadhaar-to-pan';
commit;

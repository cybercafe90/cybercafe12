-- Draft only: update the existing voter service row; do not apply without owner approval.
-- Customer selling price is deliberately not changed because the owner has not confirmed it.
-- Service remains disabled and authorization_unverified after applying this draft.
begin;

update public.instant_api_services
set provider_name = 'Developer API',
    endpoint_url = 'https://dip.salmacyber.shop/api/v1/voter_mobile_link.php',
    http_method = 'POST',
    api_key_secret_name = 'DEVLOPER_API_KEY',
    provider_cost = 10.00,
    is_enabled = false,
    authorization_verified = false
where slug = 'voter-mobile-link';

commit;

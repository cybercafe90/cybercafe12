-- Draft service registration for review. Do not apply to production.
-- The service remains disabled and unverified until provider authorization,
-- data-protection review, and an explicitly approved live test are complete.
begin;

insert into public.instant_api_services
  (slug, name, description, provider_name, endpoint_url, http_method,
   api_key_secret_name, provider_cost, customer_price, is_enabled,
   is_featured, authorization_verified, sort_order)
values
  ('pan-details',
   'PAN Details',
   'Verify PAN holder name, date of birth and gender using a 10-character PAN number. Provider contract documented; activation pending review.',
   'Developer API',
   'https://dip.salmacyber.shop/api/v1/pan_details.php',
   'POST',
   'DEVLOPER_API_KEY',
   4.00,
   50.00,
   false,
   false,
   false,
   4)
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  provider_name = excluded.provider_name,
  endpoint_url = excluded.endpoint_url,
  http_method = excluded.http_method,
  api_key_secret_name = excluded.api_key_secret_name,
  provider_cost = excluded.provider_cost,
  customer_price = excluded.customer_price,
  is_enabled = false,
  is_featured = excluded.is_featured,
  authorization_verified = false,
  sort_order = excluded.sort_order;

commit;

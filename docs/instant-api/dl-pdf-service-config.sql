-- Draft service configuration for the Developer API DL PDF endpoint.
-- Review only: do not apply to production without explicit owner approval.
-- Existing SMM DL service row is intentionally switched to Developer API only
-- when this draft is explicitly applied. It remains disabled/unverified.
begin;

insert into public.instant_api_services
  (slug, name, description, provider_name, endpoint_url, http_method,
   api_key_secret_name, provider_cost, customer_price, is_enabled,
   is_featured, authorization_verified, sort_order)
values
  ('driving-licence-hd-pdf',
   'Driving Licence HD PDF',
   'Retrieve a verified Driving Licence PDF using licence number and date of birth.',
   'Developer API',
   'https://dip.salmacyber.shop/api/v1/dl_pdf.php',
   'POST',
   'DEVLOPER_API_KEY',
   6.00,
   86.00,
   false,
   false,
   false,
   6)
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

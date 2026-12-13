-- Draft service registration for review. Do not apply to production.
-- The service remains disabled and unverified until provider authorization,
-- privacy review, and an explicitly approved live test are complete.
begin;

insert into public.instant_api_services
  (slug, name, description, provider_name, endpoint_url, http_method,
   api_key_secret_name, provider_cost, customer_price, is_enabled,
   is_featured, authorization_verified, sort_order)
values
  ('learner-licence-pdf',
   'Learner Licence PDF',
   'Retrieve a Learner Licence application PDF using its application / ID number. Provider contract documented; activation pending review.',
   'Developer API',
   'https://dip.salmacyber.shop/api/v1/ll_pdf.php',
   'POST',
   'DEVLOPER_API_KEY',
   6.00,
   50.00,
   false,
   false,
   false,
   5)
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

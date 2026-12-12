begin;

-- Register Learner's Licence PDF in the owner catalogue only.
-- Keep it disabled and unauthorised until the provider confirms HTTP method,
-- request parameter name, authentication scheme, and response format.
insert into public.instant_api_services
  (slug, name, description, provider_name, endpoint_url, http_method,
   api_key_secret_name, provider_cost, customer_price, is_enabled,
   is_featured, authorization_verified, sort_order)
values
  ('learner-licence-pdf',
   'Learner''s Licence PDF',
   'Retrieve a Learner''s Licence application PDF using an Application / ID Number. Provider protocol verification is pending.',
   'External provider',
   'https://dip.salmacyber.shop/api/v1/ll_pdf.php',
   'POST',
   'INSTANT_API_LEARNER_LICENCE_PDF_KEY',
   null,
   0,
   false,
   false,
   false,
   9)
on conflict (slug) do nothing;

commit;

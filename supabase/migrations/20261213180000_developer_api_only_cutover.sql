-- Retire the previous Instant API provider and route the supplied inventory to Developer API.
-- Every migrated service remains disabled until owner-side authorization and live tests are complete.

update public.instant_api_services
set
  provider_name = 'Developer API',
  endpoint_url = case slug
    when 'voter-mobile-link' then 'https://dip.salmacyber.shop/api/v1/voter_mobile_link.php'
    when 'aadhaar-to-pan' then 'https://dip.salmacyber.shop/api/v1/aadhaar_to_pan.php'
    when 'pan-details' then 'https://dip.salmacyber.shop/api/v1/pan_details.php'
    when 'learner-licence-pdf' then 'https://dip.salmacyber.shop/api/v1/ll_pdf.php'
    when 'driving-licence-hd-pdf' then 'https://dip.salmacyber.shop/api/v1/dl_pdf.php'
    when 'vehicle-rc-pdf' then 'https://dip.salmacyber.shop/api/v1/rc_pdf.php'
    when 'vahan-to-mobile' then 'https://dip.salmacyber.shop/api/v1/vahan_to_mobile.php'
    else null
  end,
  http_method = case slug
    when 'voter-mobile-link' then 'POST'
    when 'aadhaar-to-pan' then 'POST'
    when 'pan-details' then 'POST'
    when 'learner-licence-pdf' then 'POST'
    when 'driving-licence-hd-pdf' then 'POST'
    when 'vehicle-rc-pdf' then 'GET' -- Stored only to satisfy the catalogue constraint; the gateway does not allowlist this unverified endpoint
    when 'vahan-to-mobile' then 'GET'
    else 'GET'
  end,
  api_key_secret_name = 'DEVLOPER_API_KEY',
  provider_cost = case slug
    when 'voter-mobile-link' then 10.00
    when 'aadhaar-to-pan' then 3.50
    when 'pan-details' then 4.00
    when 'learner-licence-pdf' then 6.00
    when 'driving-licence-hd-pdf' then 6.00
    when 'vahan-to-mobile' then 6.00
    else null
  end,
  is_enabled = false,
  authorization_verified = false,
  updated_at = now()
where slug in (
  'voter-mobile-link',
  'aadhaar-to-pan',
  'pan-details',
  'learner-licence-pdf',
  'driving-licence-hd-pdf',
  'vehicle-rc-pdf',
  'vahan-to-mobile',
  'pan-verification',
  'number-details',
  'voter-status'
);

-- Verify no catalogue row retains an old provider endpoint or provider-specific key.
do $$
begin
  if exists (
    select 1
    from public.instant_api_services
    where provider_name <> 'Developer API'
       or api_key_secret_name <> 'DEVLOPER_API_KEY'
       or (endpoint_url is not null and endpoint_url not like 'https://dip.salmacyber.shop/%')
  ) then
    raise exception 'Instant API provider cutover incomplete: legacy provider configuration remains';
  end if;
end $$;

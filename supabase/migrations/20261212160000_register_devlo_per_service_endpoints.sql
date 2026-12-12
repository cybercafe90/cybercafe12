begin;

-- Register the six supplied DEVLOPER endpoint URLs without assuming their
-- HTTP methods or request/authentication contracts. Keep every service off.
update public.instant_api_services
set provider_name = 'DEVLOPER API',
    endpoint_url = case slug
      when 'vahan-to-mobile' then 'https://dip.salmacyber.shop/api/v1/vahan_to_mobile.php'
      when 'voter-mobile-link' then 'https://dip.salmacyber.shop/api/v1/voter_mobile_link.php'
      when 'aadhaar-to-pan' then 'https://dip.salmacyber.shop/api/v1/aadhaar_to_pan.php'
      when 'pan-verification' then 'https://dip.salmacyber.shop/api/v1/pan_details.php'
      when 'driving-licence-hd-pdf' then 'https://dip.salmacyber.shop/api/v1/dl_pdf.php'
      when 'learner-licence-pdf' then 'https://dip.salmacyber.shop/api/v1/ll_pdf.php'
      when 'vehicle-rc-pdf' then 'https://dip.salmacyber.shop/api/v1/rc_pdf.php'
      else endpoint_url
    end,
    api_key_secret_name = 'DEVLOPER_API_KEY',
    is_enabled = false,
    authorization_verified = false
where slug in (
  'vahan-to-mobile',
  'voter-mobile-link',
  'aadhaar-to-pan',
  'pan-verification',
  'driving-licence-hd-pdf',
  'learner-licence-pdf',
  'vehicle-rc-pdf'
);

do $$
declare
  updated_count integer;
begin
  get diagnostics updated_count = row_count;
  if updated_count <> 7 then
    raise exception 'Expected 7 DEVLOPER catalogue services, updated %; check missing service rows before applying.', updated_count;
  end if;
end $$;

commit;

-- Retire unsupported legacy services without deleting rows referenced by historical orders.
-- Set Vahan-to-Mobile customer price to the owner-approved INR 100.
begin;

alter table public.instant_api_services
  add column if not exists is_archived boolean not null default false;

update public.instant_api_services
set is_enabled = false,
    is_archived = true,
    updated_at = now()
where slug in ('pan-verification', 'number-details', 'voter-status');

update public.instant_api_services
set customer_price = 100.00,
    updated_at = now()
where slug = 'vahan-to-mobile'
  and provider_name = 'Developer API'
  and endpoint_url = 'https://dip.salmacyber.shop/api/v1/vahan_to_mobile.php';

commit;

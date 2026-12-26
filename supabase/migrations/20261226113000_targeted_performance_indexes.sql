-- Targeted indexes from the 2026-12-26 Supabase performance advisor review.
-- These indexes support foreign-key lookups and avoid redundant unique-index maintenance.

create index if not exists instant_api_test_promotions_service_slug_idx
  on public.instant_api_test_promotions (service_slug);

create index if not exists shop_service_requests_assigned_to_idx
  on public.shop_service_requests (assigned_to);

create index if not exists shop_service_requests_created_by_idx
  on public.shop_service_requests (created_by);

-- Both indexes were verified to be identical unique indexes on (owner_id), with
-- neither owned by a table constraint. Keep the canonical one-shop-per-owner index.
drop index if exists public.shop_profiles_owner_id_uidx;

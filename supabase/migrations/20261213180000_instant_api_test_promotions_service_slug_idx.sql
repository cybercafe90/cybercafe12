-- Cover the foreign key used by RC test-promotion service lookups and joins.
create index if not exists instant_api_test_promotions_service_slug_idx
  on public.instant_api_test_promotions (service_slug);

# Pending migration — not applied

This migration was present in the repository but did not exist in the production Supabase migration history at the time of the 2026-11-29 audit. It changes the configured provider endpoint for the vehicle RC PDF service to a third-party host and changes the provider cost. It has been moved out of `supabase/migrations` so a migration-history repair cannot silently activate that provider change.

Review the provider contract, existing approved Saif Zone integration, credentials and endpoint before deciding whether to reintroduce this as a new, explicitly approved migration.

```sql
begin;

-- The provider's documented RC PDF route is /api/rc-pdf.php (GET).
-- Keep the service's existing enable/authorization flags unchanged; activation
-- remains an explicit owner decision after the rotated key is installed/tested.
update public.instant_api_services
set endpoint_url = 'https://api.smmtopserver.shop/api/rc-pdf.php',
    http_method = 'GET',
    provider_cost = 10,
    updated_at = now()
where slug = 'vehicle-rc-pdf';

commit;
```

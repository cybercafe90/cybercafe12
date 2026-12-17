# Live visitor analytics preview

This feature is staged on `preview/live-human-visitor-analytics` and is not deployed.

## What it adds
- Owner-only dashboard at `/admin/traffic-monitor`.
- Anonymous visitor and session IDs generated in the browser.
- Page views, 30-day unique visitors, active sessions, top pages, sources and 14-day chart.
- Known crawler/user-agent exclusions, Do Not Track respect, admin route exclusion and owner/admin/agent role exclusion.
- No IP address, full referrer URL, query string, form value, Aadhaar/PAN or contact information is collected.

## Activation checklist
1. Review and apply `supabase/migrations/202612180001_site_traffic_analytics.sql` to the intended Supabase project.
2. Confirm the private schema exposes `private.is_owner()` to the function owner (the function uses the existing owner check).
3. Enable daily retention cleanup (90 days) after confirming `pg_cron` is available; see the commented schedule at the end of the migration.
4. Run `npm run build` and `npm run lint`.
5. Deploy a preview build and verify owner access, anonymous tracking, DNT exclusion, staff exclusion and no data exposure to anon.
6. Only after explicit approval, merge to main and deploy production.

## Important limits
Human-vs-bot classification is heuristic, not perfect. A persistent random browser ID is pseudonymous and can be reset or shared. Active visitors are sessions with a heartbeat in the last 30 seconds; the dashboard refreshes every 15 seconds. Analytics begins only after the SQL migration is applied. The migration is deliberately not applied to production by this change.

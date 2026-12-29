# Multi-tenant QR Print

## Architecture fit

The production repository is React 19 + TypeScript + Vite + React Router on Cloudflare Pages, not Next.js App Router. The feature is integrated using the repository's actual routing and Supabase Edge Function conventions. The new subsystem is deliberately namespaced (print_shops, print_shop_jobs, print_shop_subscriptions) because shop_profiles / shop_subscriptions already belong to Smart Shop QR and print_jobs already stores the legacy single-shop print queue.

## Payment boundary

- Customer print jobs are counter-payable only. The QR flow has no checkout or payment claim.
- The old /print customer Razorpay checkout UI is retired. Legacy print-orders create/order/verify actions return HTTP 410; legacy tracking remains read-only.
- The Razorpay webhook no longer activates legacy print_jobs.
- Razorpay is used by print-shop-subscriptions only for new print-shop SaaS plan purchases (₹199/₹499/₹999/₹1,999, 30 days). Activation uses the database transaction function activate_print_shop_subscription.
- The existing Smart Shop QR subscription integration is preserved separately.

## Routes and services

- /print/:shopSlug — public customer upload, price estimate, token and status.
- /partner — owner email magic-link login, live queue, rate setup, QR standee link and subscription checkout.
- /admin/print-shops — owner-role administration, shop onboarding/invitation, activation/pause/extension and two-hour storage purge.
- supabase/functions/print-shop-orders — shop lookup, signed upload URLs, job creation, status tracking, admin onboarding and purge.
- supabase/functions/print-shop-subscriptions — authenticated shop-owner Razorpay order and payment verification.
- supabase/migrations/20261229000100_multi_tenant_qr_print.sql — isolated tables, RLS, private bucket, counters, realtime and activation RPC.
- electron/ — optional BabaPrint wrapper.

## Deployment sequence (do not deploy without release approval)

1. Review the branch and run repository CI first.
2. Apply the SQL migration to a non-production Supabase branch. Do not apply it directly to the production project as part of code review.
3. Deploy print-shop-orders and print-shop-subscriptions Edge Functions to that test project with JWT gateway verification enabled. Both functions also validate the user token themselves for privileged operations.
4. Confirm Supabase secrets already exist: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET. Never add secrets to Vite variables.
5. Configure the existing Razorpay webhook as before for Smart Shop QR and other non-print subscriptions. The new print subscription verify endpoint validates Razorpay's order/payment signature and fetches the captured payment server-side; no browser callback alone activates a subscription.
6. Set Cloudflare Pages build command to npm run build, output directory dist. No Next.js adapter is required.
7. Test anon customer upload, cross-shop isolation, owner realtime access, rejected job cleanup, expired shop blocking, Razorpay test-mode subscription activation, and admin purge in the test project.
8. Promote only after explicit approval and a production backup.

## Counter payment and print behavior

The estimated price is a shop-configured estimate. The customer pays the actual amount determined by the shop at collection. Duplex discount is treated as a per-job reduction capped at the pre-discount amount. PDF page count currently has a manual fallback field; images and DOCX require the operator/customer to enter page count. Add a pinned PDF.js dependency and worker configuration before advertising automatic PDF page detection as complete.

Browser printing uses the print dialog unless Chrome is launched with --kiosk-printing. For true silent print, build the Electron app from electron/ on Windows using npm install then npm run dist:win. Configure a real tray icon before release. Test driver defaults and page size with the actual printer; silent printing can send output to the system's default printer.

## Security review notes

- Public clients never select the raw print shop table. Public shop details are returned through the Edge Function allowlist.
- Signed upload URLs are short-lived; files remain in a private bucket.
- Tracking uses a random client-held secret stored only as a SHA-256 hash in the job table.
- RLS scopes shop queue and storage access to the owning user; Super Admin is checked against user_roles.role='owner'.
- Admin onboarding invites an owner by email. If that email already has an Auth account, provision the shop against its existing user UUID through a dedicated admin-only workflow rather than attempting to invite a duplicate account.
- The current frontend is an initial implementation: before production, add a PDF.js page counter, robust Electron tray icon, retryable file-deletion state, automatic cleanup schedule, and full Playwright coverage. Validate all functions with Deno check and Supabase security/performance advisors.

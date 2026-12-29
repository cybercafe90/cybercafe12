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
- supabase/functions/print-shop-orders — public shop lookup, signed upload URLs, job creation, status tracking and rate limiting.
- supabase/functions/print-shop-admin — owner-role onboarding/invitations, metrics, activation/pause/extension, billing history and orphan purge.
- supabase/functions/print-shop-job-actions — owner-authorized print completion/rejection and storage deletion with retry-safe cleanup.
- Existing supabase/functions/razorpay-webhook — validates and activates print-shop subscriptions through the existing signed webhook pipeline while retaining other payment handlers.
- supabase/functions/print-shop-subscriptions — authenticated shop-owner Razorpay order and payment verification.
- supabase/migrations/20261229000100–20261229000500 — isolated tables, RLS, private bucket, counters, realtime, owner-field guard and API rate limits.
- electron/ — optional BabaPrint wrapper.

## Deployment sequence (do not deploy without release approval)

1. Review the branch and run repository CI first.
2. Apply the SQL migration to a non-production Supabase branch. Do not apply it directly to the production project as part of code review.
3. Deploy print-shop-orders and print-shop-subscriptions Edge Functions to that test project with JWT gateway verification enabled. Both functions also validate the user token themselves for privileged operations.
4. Confirm Supabase secrets already exist: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET. Never add secrets to Vite variables.
5. Keep the existing Razorpay webhook URL and secret. The webhook now also recognizes print_shop_subscriptions and calls the atomic activation RPC; the owner verification endpoint independently checks the checkout signature and fetches the captured payment server-side. No browser callback alone activates a subscription.
6. Set Cloudflare Pages build command to npm run build, output directory dist. No Next.js adapter is required.
7. Test anon customer upload, cross-shop isolation, owner realtime access, rejected job cleanup, expired shop blocking, Razorpay test-mode subscription activation, and admin purge in the test project.
8. Promote only after explicit approval and a production backup.

## Counter payment and print behavior

The estimated price is a shop-configured estimate. The customer pays the actual amount determined by the shop at collection. Duplex discount is treated as a per-job reduction capped at the pre-discount amount. PDF files are counted in the browser using a version-pinned PDF.js module and worker loaded from jsDelivr; if the CDN or PDF parser fails, the user can enter the count manually. Images and DOCX use the manual page-count field.

Browser printing uses the print dialog unless Chrome is launched with --kiosk-printing. For true silent print, build the Electron app from electron/ on Windows using npm install then npm run dist:win. For Chrome kiosk mode, create a Windows shortcut with target: `"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --kiosk-printing --app=https://babacybercafe.in/partner` (adjust the Chrome executable path if installed elsewhere). The Electron wrapper includes a compact tray icon. Test driver defaults and page size with the actual printer; silent printing can send output to the system's default printer.

## Security review notes

- Public clients never select the raw print shop table. Public shop details are returned through the Edge Function allowlist.
- Signed upload URLs are short-lived; files remain in a private bucket.
- Tracking uses a random client-held secret stored only as a SHA-256 hash in the job table.
- RLS scopes shop queue and storage access to the owning user; Super Admin is checked against user_roles.role='owner'.
- Admin onboarding looks up an existing Auth user by email and only sends an invitation if no matching account exists.
- Shop owners can edit name and rates but a database trigger blocks changes to owner identity, slug, plan, subscription state, expiry and activation flags.
- The current branch still requires CI validation, manual Windows printer testing (especially DOCX handling), a scheduled invocation of the orphan purge, and full Playwright coverage. Browser printing requires the print dialog unless Chrome is launched with --kiosk-printing; the Electron helper is the silent-print path for PDF/images and converts DOCX to printable HTML with Mammoth. DOCX pagination/formatting must be tested against representative customer files. Validate all functions with Deno check and Supabase security/performance advisors.

# BABA'S SMART SHOP QR — implementation notes

## Scope and production state

This feature is part of the production React 19 + Vite + TypeScript application. The fresh-onboarding implementation was merged to `main` in commit `ebd9d2496f04ad5bb5ad5afe371d42076dc84cf6`. The production migration `20261226110000_smart_shop_fresh_onboarding_reset` has been applied to the configured Supabase project. Cloudflare's production deployment workflow must be checked after each main-branch change; a successful preview is not proof of a successful production deployment.

The production database was checked during the 2026-12-26 audit: 2 shop profiles, 0 published profiles, 2 suspended/unpublished profiles, 1 username mapping, 1 QR scan event, 0 payment orders, 0 subscriptions and 0 archived revisions. No customer profile was reset or deleted by deployment. A profile revision is created only when an eligible owner submits fresh details.

## Existing application fit

The current portal is React 19 + Vite + TypeScript + React Router with Supabase Auth/Postgres/Storage. Smart Shop QR remains a module in this stack; it does not introduce a separate Next.js application.

## Confirmed product rules

- One shop per authenticated account, enforced by a unique database index.
- Shop logo is optional in the current registration form. When supplied, it must be JPG/PNG/WebP, maximum 2 MB, and is stored under an owner-scoped `shop-logos/<auth.uid()>/...` path.
- Public display consent is stored in the database with a server-generated acceptance timestamp. Owners can withdraw consent; the public profile RPC then stops returning the shop profile.
- New registrations start as `pending_payment`, unpublished and on the Free placeholder plan. Basic, Starter, Pro and Business annual plans are available from the live catalogue; current fallback display prices are ₹299, ₹499, ₹999 and ₹1,999 respectively. The owner can update catalogue prices in Admin → Subscriptions. The server-side checkout validates the live catalogue and the verified Razorpay webhook remains the publication gate.
- Public profile fields are only displayed after the owner accepts the public-display consent in registration. Consent is persisted and can be withdrawn from the dashboard.

## Domain portability

A shop's permanent identity is its UUID plus stable `slug`. The QR target is generated from `VITE_PUBLIC_SITE_URL` (or the browser origin when unset) plus the slug. Do not persist the full domain in shop tables. A future domain change requires a new canonical-origin setting and redirects from the old domain. Keep the old domain and redirect active while printed QR codes remain in circulation.

## Security model

- Raw shop rows are not publicly selectable. Public pages call `get_public_shop_profile(slug)`, which returns an explicit allowlist.
- Owners can edit their own public details but cannot change owner, plan, status or publication state through customer requests.
- New customer profiles are created as Free, `pending_payment` and unpublished by the service-role registration RPC. Public-display consent is required at registration and can be withdrawn. Customer-side writes cannot control subscription or publication state.
- Logo bucket reads are public; writes/deletes are restricted to the authenticated owner's folder and the bucket enforces a 2 MB image MIME allowlist.
- Scan events are written only by the `shop-scan` Edge Function using the service role. The function is deployed as active version 3 with gateway JWT verification disabled; the endpoint validates the slug, checks the published shop, restricts browser origins and stores only a daily HMAC visitor hash. The service-role key is never included in frontend code.
- The function stores only a daily HMAC of the proxy-derived request IP and the India-local day; it prefers `cf-connecting-ip` / `x-real-ip` and does not trust the client-controlled left-most `x-forwarded-for` value. Raw IP and user-agent values are not persisted. It deduplicates a visitor per shop per day. This is approximate unique-IP analytics, not person-level identity or proof of a physical QR scan.
- The analytics RPC is SECURITY INVOKER and checks shop ownership. It returns daily counts for a bounded 1–90 day window.
- UPI deep links open a payment app; they do not confirm payment. Paid features require signed server-side payment verification.

## Routes and current feature code

- `/smart-shop-qr`: owner account sign-up/sign-in, one-shop registration, mandatory logo upload, owner dashboard and profile editor.
- `/shop/:slug`: public digital shop profile and contact/social/UPI links.
- `/admin/smart-shop-qr`: owner-only shop directory, search, suspend/reactivate and publish/hide controls.
- QR layouts: logo-centred and premium branded. QR URLs include `src=qr` for scan-source attribution.
- QR exports: PNG image, SVG image endpoint and A4 print sheet using the browser's Print / Save as PDF flow. QR images are currently rendered by the QR Server image endpoint; the endpoint receives the public shop URL (not private shop data). Verify scans on several phone cameras and print sizes before physical production.
- Scan analytics: 30-day dashboard summary and daily chart, backed by `shop-scan` Edge Function and `get_shop_scan_analytics` RPC.
- Cloudflare `.pages.dev` previews disable registration, sign-in and admin moderation because the current Pages preview build has the production Supabase public URL/key. Do not enter credentials or register accounts in a preview. Public profiles may render, but analytics is not a production-readiness test.

## Analytics setup required before enabling

1. Review and apply all six Smart Shop QR migrations (`20261225120000` through `20261225140000`) in order in an isolated Supabase environment first.
2. Deploy `supabase/functions/shop-scan/index.ts` as Edge Function `shop-scan` with JWT verification disabled, as configured in `supabase/config.toml`. The function performs its own input validation and exposes no privileged read/write data.
3. Configure Edge Function secrets in Supabase Dashboard:
   - `SHOP_ANALYTICS_HMAC_SECRET`: a random secret of at least 32 characters. Generate/store it outside source control; never commit it.
   - `SHOP_PUBLIC_ORIGINS`: optional comma-separated HTTPS origins if the portal uses additional domains.
4. Confirm `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are available to the Edge Function runtime as platform-provided secrets. Never expose the service-role key to Vite.
5. Validate CORS, function invocations, daily deduplication, owner-only analytics, and deletion/suspension behavior in a non-production environment.

## Remaining before launch

- Create/connect a dedicated non-production Supabase environment and validate signup, email verification, one-shop enforcement, logo storage, public profile and admin moderation end to end.
- Run the repository's lint, TypeScript build, Playwright and Edge Function checks; review all findings. The first full browser-test attempt exposed a missing Chromium installation in the remediation workflow; the workflow now installs Chromium before rerunning browser tests.
- Verify PNG/SVG output on Android and iOS cameras, different print sizes and A4 output. SVG is supplied by the QR image endpoint and is not a custom branded vector composition.
- Add operational rate limiting/bot protection if analytics abuse becomes material. Daily IP deduplication is not a substitute for a dedicated abuse-control service.
- Decide paid-plan prices and payment flow before enabling subscriptions.
- Apply production migrations, deploy the Edge Function and merge to `main` only after explicit approval.

## Important payment rule

A UPI QR or UPI deep link only opens a payment app. It is not proof that a payment succeeded. Paid features must be activated only after server-side verification of the payment provider's signed webhook or verified transaction status.

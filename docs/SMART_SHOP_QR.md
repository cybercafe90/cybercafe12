# BABA'S SMART SHOP QR — production operations

## Production state (2026-12-26)

Smart Shop QR is part of the production React 19 + Vite + TypeScript + React Router application.

- Fresh-onboarding implementation merged to `main`: `ebd9d2496f04ad5bb5ad5afe371d42076dc84cf6`.
- Supabase migration `smart_shop_fresh_onboarding_reset` applied to project `dyzyfugxzsdvboxerbxv`.
- Cloudflare Pages production deployment for that commit: `ccec7653-cdc6-4fb4-93ec-ba1a7ec082e3`, deployment URL `https://ccec7653.babacybercafe.pages.dev`; aliases include `https://babacybercafe.in` and `https://www.babacybercafe.in`.
- Production DB inventory at audit time: 2 shop profiles, 0 published, 2 suspended/unpublished, 1 username mapping, 1 QR scan event, 0 payment orders, 0 subscriptions and 0 archived profile revisions. Deployment did not delete or reset any customer profile.

## Product and registration rules

- One shop per verified account.
- Shop logo is optional in the current registration form. When supplied, it must be JPG, PNG or WebP, maximum 2 MB, stored under the owner-scoped `shop-logos/<auth.uid()>/...` path.
- Public display consent is required at registration and can be withdrawn by the owner.
- New registrations start on the Free placeholder plan with status `pending_payment` and `is_published=false`.
- Paid annual plans: Basic, Starter, Pro and Business. Current fallback display prices are ₹299, ₹499, ₹999 and ₹1,999. The live plan catalogue is authoritative; an owner can change plan prices in Admin → Subscriptions.
- Monthly Servicing is a ₹99 / 30-day add-on; the actual live catalogue is authoritative.
- A shop becomes publicly visible only after the server verifies the paid subscription and the Razorpay webhook activates publication. A UPI link or client-side success callback is not proof of payment.

## Fresh onboarding and data preservation

- An owner can sign in with their existing account and submit fresh shop details only if the existing profile is `suspended` or `archived` and unpublished.
- Before reusing that profile, the database writes the complete previous row into `public.shop_profile_revisions` in the same transaction.
- The shop UUID and stable QR slug are preserved. The profile is reset to Free placeholder / `pending_payment` / unpublished and plan expiry values are cleared.
- Auth account, password hash, username mapping, payment orders, subscription history, scan events and audit logs are not deleted.
- Active or published profiles cannot be overwritten through this route.
- The private archive has RLS enabled; direct SELECT is revoked from anon and authenticated. The service role alone can read/write it.
- No production profile has yet been refreshed; the archive remains empty until an eligible owner submits new details.

## Security model

- Raw shop rows are not publicly selectable. Public pages use `get_public_shop_profile(slug)`, which returns an explicit allowlist only for active, published, consented profiles with a currently active paid subscription.
- Customer-side writes cannot set owner, plan, status or publication state.
- `smart-shop-auth` manually validates the Supabase Bearer token and verified email; gateway JWT verification is disabled for this function because it performs its own authentication.
- `smart-shop-checkout` requires JWT verification. `razorpay-webhook` disables gateway JWT verification and validates the provider signature itself.
- `shop-scan` is deployed as active version 3 with `verify_jwt=false`, matching `supabase/config.toml`. The gateway setting was corrected during the 2026-12-26 audit.
- Scan analytics stores a daily HMAC of the proxy-derived IP and India-local date; raw IP and user-agent are not stored. This is approximate unique-IP analytics, not person-level identity or proof of a physical scan.
- Service-role keys and provider secrets must remain in Supabase Edge Function secrets, never in frontend `VITE_*` variables.

## Routes and features

- `/smart-shop-qr`: account registration/sign-in, shop onboarding, plan selection, owner dashboard and profile editing.
- `/shop/:slug`: public digital shop profile and contact/social/UPI links.
- `/admin/smart-shop-qr`: owner-only shop directory and moderation.
- QR layouts: logo-centred and premium branded.
- QR exports: PNG, SVG and A4 print sheet using browser print/save-to-PDF.
- Scan analytics: dashboard summary and daily chart backed by `shop-scan` and `get_shop_scan_analytics`.
- Preview builds use production Supabase public configuration and disable registration/sign-in/admin moderation. Never enter customer credentials or create real accounts in a Pages preview.

## Verified production function configuration

| Function | Version | Gateway JWT |
|---|---:|---|
| `smart-shop-auth` | 1 | Off; function validates Bearer session itself |
| `smart-shop-checkout` | 3 | On |
| `razorpay-webhook` | 32 | Off; function verifies Razorpay signature |
| `shop-scan` | 3 | Off; public analytics endpoint |

Function status does not prove provider secrets are configured correctly. Secret values are intentionally not displayed by the deployment listing. Validate Resend, Razorpay and analytics secrets using controlled tests.

## Remaining customer-acceptance tests

1. Register a dedicated test account and verify email confirmation, username claim, login and welcome email.
2. Test a fresh onboarding with an eligible suspended profile only after its owner explicitly submits updated details; confirm the revision archive receives the old profile and the slug remains unchanged.
3. Use Razorpay test mode to verify order creation, signature validation, webhook idempotency, subscription activation and publication. Do not use real customer money.
4. Open a published test shop from a normal browser and confirm a scan event is recorded; confirm unpublished shops are not tracked.
5. Verify QR scans on Android/iOS cameras and test A4 print output.
6. Confirm the Resend, Razorpay and `SHOP_ANALYTICS_HMAC_SECRET` settings through successful tests; do not infer secret presence from function status.
7. Review public analytics abuse/rate limits before marketing campaigns. Daily HMAC deduplication is not a substitute for endpoint rate limiting.

## Important payment rule

UPI deep links open a payment application; they do not confirm payment. Paid entitlements and publication must be activated only by trusted server-side payment verification.

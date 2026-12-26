# Smart Shop QR account migration and onboarding

## Customer flow

1. Register My Shop opens the shop-details form.
2. The customer reviews and confirms the shop details.
3. The customer enters account email, username and password.
4. Supabase Auth verifies the email and returns to the Smart Shop QR portal.
5. The verified account is completed by the `smart-shop-auth` Edge Function.
6. A new profile is created as `pending_payment`, unpublished and on the Free placeholder plan.
7. The customer chooses Basic, Starter, Pro or Business and pays through Razorpay.
8. The verified Razorpay webhook activates the subscription and publication.

## Existing-account fresh onboarding

- Existing owners sign in using their current Supabase Auth account.
- An existing profile can be reused only when status is `suspended` or `archived` and `is_published=false`.
- The old profile is snapshotted in `public.shop_profile_revisions` before the update, in the same database transaction.
- The existing shop UUID and stable QR slug are retained.
- The updated profile returns to Free placeholder / `pending_payment` / unpublished until a new paid subscription is verified.
- Active or published profiles cannot be overwritten.
- Auth users, password hashes, usernames, payment orders, subscription records, scan events and audit history are preserved. No hard delete is performed by this workflow.

## Backend security

- `smart-shop-auth` validates the Supabase Bearer session and requires a verified email for registration completion.
- Username mappings are private under RLS; direct access is revoked from anon and authenticated roles.
- Username login delegates password verification to Supabase Auth and uses shared rate limits.
- Registration validation is server-side. A service-role-only SECURITY DEFINER RPC with a fixed empty search path performs the username/profile operation transactionally.
- The RPC serializes concurrent registration attempts by owner ID.
- The archive table has RLS enabled and no direct read grants for anon or authenticated users. The service role alone has access.
- Passwords are never stored in application tables or sent in plaintext email. The welcome email contains a one-time password setup/recovery link.

## Plan and payment controls

- Paid plans are Basic, Starter, Pro and Business; Monthly Servicing is an add-on.
- The live `shop_plans` catalogue is authoritative for checkout. The UI fallback is display-only.
- Owner plan-price changes use the audited `admin_update_shop_plan_price` RPC. Existing orders/subscriptions retain their original amounts; new checkouts use the updated catalogue price.
- Only the verified Razorpay webhook activates paid entitlements and public publication.

## Production deployment record (2026-12-26)

- PR #193 merged to `main` as `ebd9d2496f04ad5bb5ad5afe371d42076dc84cf6`.
- Cloudflare production deployment: `ccec7653-cdc6-4fb4-93ec-ba1a7ec082e3`, URL `https://ccec7653.babacybercafe.pages.dev`; custom-domain aliases include `babacybercafe.in` and `www.babacybercafe.in`.
- Supabase migration `smart_shop_fresh_onboarding_reset` applied.
- `smart-shop-auth` active version 1; `smart-shop-checkout` active version 3; `razorpay-webhook` active version 32; `shop-scan` active version 3 with gateway JWT verification disabled.
- Permission checks confirmed anon/authenticated cannot read `shop_profile_revisions` or execute the registration RPC; service_role can.
- Production inventory at audit time: 2 suspended/unpublished profiles, 0 published profiles, 1 username mapping, 1 QR scan event, 0 payment orders, 0 subscriptions and 0 archived revisions. No old profile has been reset yet.

## Required server secrets

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `TRACK_RATE_SECRET`
- `RESEND_API_KEY`
- `EMAIL_FROM`
- Razorpay checkout/webhook secrets
- `SHOP_ANALYTICS_HMAC_SECRET` (at least 32 characters)

Keep all secrets in Supabase Edge Function secrets. Never put them in frontend `VITE_*` variables. The management listing does not reveal secret values; verify them through controlled email/payment/analytics tests.

## Migration and release notes

The production database already contains the Smart Shop username/legacy bridge migrations, plan pricing migration and fresh-onboarding migration. The latest fresh-onboarding migration is recorded as `smart_shop_fresh_onboarding_reset`. Do not manually reapply older migration files.

Complete controlled tests for new registration, existing suspended accounts, email verification, username collisions, plan price changes, Razorpay test checkout, webhook activation, publication and QR scans before declaring the customer journey fully accepted.

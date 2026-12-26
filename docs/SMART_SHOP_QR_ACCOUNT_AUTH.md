# Smart Shop QR account migration and onboarding

## Customer flow

1. Register My Shop opens the owner and shop-details form first.
2. The customer reviews and confirms the details.
3. The customer enters the account email, username and password.
4. Supabase Auth verifies the email and returns to the Smart Shop QR portal.
5. The verified account is completed by the `smart-shop-auth` Edge Function.
6. The server creates a private `pending_payment` shop profile; no public profile or QR is activated.
7. The customer chooses Basic, Starter, Pro or Business and pays through Razorpay. The existing verified webhook activates the subscription and publication.

## Backward compatibility

- Existing Auth users, email verification and password hashes remain unchanged.
- Existing shop profiles, QR slugs, payment orders and subscriptions are not deleted or overwritten.
- Existing usernames are backfilled from legacy Auth metadata. Collisions are skipped for manual review.
- Existing accounts without a username can set one after signing in.
- Existing accounts without a shop profile can finish the registration form using their existing verified account.
- A duplicate owner profile causes the migration to stop for manual reconciliation; it is never automatically deleted or merged.

## Backend security

- `smart-shop-auth` validates the Supabase bearer session and requires a verified email for registration completion.
- Username mappings are private under RLS; direct access is revoked from anon and authenticated roles.
- Username login delegates password verification to Supabase Auth and uses shared rate limits.
- Registration validation is server-side. A service-role-only SECURITY DEFINER RPC with a fixed search path creates the username mapping and pending shop profile in one transaction.
- The RPC is idempotent and returns an existing profile rather than overwriting it.
- New profiles are always `pending_payment`, unpublished, and on the legacy Free placeholder plan. The current Razorpay webhook remains the only paid activation path.
- Passwords are never stored in application tables or sent in plaintext email.

## Email

After successful account/shop completion, Resend sends the approved short welcome email with the username and a single-use Supabase Auth password setup link. The login URL is `https://babacybercafe.in/smart-shop-qr`.

## Required server secrets

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `TRACK_RATE_SECRET`
- `RESEND_API_KEY`
- `EMAIL_FROM`

Keep all secrets in Supabase Edge Function secrets. Never put them in frontend `VITE_*` variables.

## Deployment order

1. Apply `20261226013000_smart_shop_username_auth.sql`.
2. Apply `20261226120000_smart_shop_legacy_registration_bridge.sql`.
3. Confirm the Auth redirect allow-list contains `https://babacybercafe.in/smart-shop-qr`.
4. Verify the Edge Function secrets, then deploy `smart-shop-auth`.
5. Deploy the frontend.
6. Test new registrations, existing accounts with/without shops, email verification, username collisions, paid checkout, webhook activation, publication and QR scans.

All schema changes are additive and designed to preserve legacy records. Deploy only after the migration has been rehearsed on a separate database and all checks pass.

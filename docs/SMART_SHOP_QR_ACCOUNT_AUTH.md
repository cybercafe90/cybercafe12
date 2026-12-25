# Smart Shop QR account authentication

## Registration and sign-in

- Registration uses Supabase Auth's standard email/password signup and requires email confirmation when enabled in the project's Auth settings.
- The selected username is stored as signup metadata and is not treated as a verified username until the email is confirmed.
- After a verified session is established, the frontend calls the `smart-shop-auth` Edge Function to claim the username.
- Usernames are normalized to lowercase and must contain 3–24 letters, digits or underscores.
- Username mappings are stored in `public.smart_shop_usernames`. RLS is enabled and direct access is revoked from `anon` and `authenticated`; only the service role can access the mapping.
- Sign-in accepts username and password. The Edge Function resolves the username to the private Auth email and delegates password verification to Supabase Auth.
- Login and username-claim attempts are rate-limited through the existing `consume_rate_limit` infrastructure. IP and username identifiers are hashed before persistence.

## Welcome email

After email confirmation and successful username activation, the server sends a short Resend welcome email:

- Welcome!
- Greetings from BABA'S CYBER CAFE.
- Username: the registered username
- Login URL: https://babacybercafe.in/smart-shop-qr
- Thank you.

The actual password is never included in the email, database, logs, or welcome-email status record. Password verification and hashing remain inside Supabase Auth. Password recovery continues through Supabase's secure email-reset flow and requires the registered email address.

## Required server configuration

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `TRACK_RATE_SECRET`
- `RESEND_API_KEY`
- `EMAIL_FROM`

Keep all values server-side in Supabase Edge Function secrets. Do not add them to any `VITE_*` or `NEXT_PUBLIC_*` environment variable.

## Deployment order

1. Apply `20261226013000_smart_shop_username_auth.sql`.
2. Deploy `smart-shop-auth` with gateway JWT verification disabled because it supports both public username/password login and authenticated username activation. The function verifies bearer sessions for the activation action and rate-limits login itself.
3. Deploy the frontend build.
4. Test email confirmation, username activation, duplicate username handling, username login, password recovery, rate limits and Resend delivery in a non-production environment before enabling the flow on the live domain.

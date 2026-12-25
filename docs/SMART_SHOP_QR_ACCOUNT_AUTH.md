# Smart Shop QR account authentication

## Registration and sign-in

- Registration collects a private email address, a unique username and a password.
- Usernames are normalized to lowercase and must contain 3–24 letters, digits or underscores.
- The `smart-shop-auth` Edge Function creates the Supabase Auth user, stores only the username-to-user-ID mapping, and returns a generic response for duplicate email/username attempts.
- Sign-in accepts username and password. The Edge Function resolves the username to the private Auth email and delegates password verification to Supabase Auth.
- Username mappings are stored in `public.smart_shop_usernames`. RLS is enabled and direct access is revoked from `anon` and `authenticated`; only the service role can access the mapping.
- Login and registration attempts are rate-limited through the existing `consume_rate_limit` infrastructure. The IP and username identifiers are hashed before persistence.

## Welcome email

The server sends a short Resend welcome email after successful account creation:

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
2. Deploy `smart-shop-auth` with gateway JWT verification disabled; the function verifies user passwords through Supabase Auth and rate-limits requests itself.
3. Deploy the frontend build.
4. Test duplicate username/email handling, login, password recovery, rate limits and Resend delivery in a non-production environment before enabling the flow on the live domain.

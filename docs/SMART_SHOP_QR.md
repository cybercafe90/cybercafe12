# BABA'S SMART SHOP QR — implementation notes

## Scope and deployment boundary

This feature is being developed on `feature/smart-shop-qr`. The production branch `main`, live Cloudflare Pages deployment, and live Supabase database are not changed by these commits. The SQL files are migrations for review; they have not been applied.

## Existing application fit

The current portal is React 19 + Vite + TypeScript + React Router with Supabase Auth/Postgres/Storage. Smart Shop QR should remain a feature module inside this stack. Do not introduce a second Next.js application for this product.

## Domain portability

A shop's permanent identity is its UUID plus stable `slug`. The public QR target is generated at runtime from a single configurable canonical origin and the stable slug, for example:

```text
https://babacybercafe.in/shop/<slug>
```

Do not store the full domain in `shop_profiles`, subscriptions, or scan events. A later domain change should update the canonical-origin configuration and add redirects from the old domain. Keep the old domain and its redirect active for as long as printed QR codes are in circulation. A QR that embeds the old URL cannot be made to follow a new domain if the old domain is allowed to expire.

## Confirmed product rules\n\n- One shop per authenticated account, enforced by a unique owner index (not only by the form).\n- Shop logo is mandatory, limited to JPG/PNG/WebP and 2 MB in the customer UI, and stored under an owner-scoped `shop-logos/<auth.uid()>/...` path.\n- Registration is automatic on the Free plan. Paid plan prices remain undecided and paid checkout is not enabled.\n\n## Database security decisions

- Raw shop profile rows are not publicly selectable. Public shop pages must use `public.get_public_shop_profile(slug)`, which returns an explicit allowlist of public fields.
- Owners can create and edit their own shop details. They cannot grant themselves a paid plan, un-suspend a shop, publish an unpublished shop, or transfer ownership through the customer portal.
- New customer registrations are forced to the Free plan and active/published defaults by a database trigger. No paid plan price has been activated or assumed.
- Subscription records are intended to be written by trusted server-side payment/webhook code, not by the browser.
- Admin plan changes and moderation use the existing private owner-role helper.

## Feature routes and current implementation\n\n- `/smart-shop-qr`: owner sign-up/sign-in, one-shop registration, required logo upload, owner dashboard, profile editor and two QR presentation layouts.\n- `/shop/:slug`: public shop profile.\n- `/admin/smart-shop-qr`: owner-only moderation list with search, suspend/reactivate and publish/hide controls (RLS remains authoritative).\n- QR target uses `VITE_PUBLIC_SITE_URL` when configured, otherwise the current browser origin. QR image rendering currently uses the QR Server image endpoint and sends only the public shop URL to that provider. Logo-centred QR uses high error correction, but must be scanned on multiple phones before physical production.
- Cloudflare `.pages.dev` previews explicitly disable shop registration, sign-in and admin moderation because the current Pages preview build receives the production Supabase public URL/key. Do not enter credentials or register accounts in a preview. The preview is interface-only until a separate non-production Supabase project/branch is connected.\n- QR image open and browser print/save-PDF controls are present. A native server-generated A4 PDF/SVG export, scan analytics ingestion, and end-to-end automated tests are not yet implemented. Do not advertise these as completed capabilities.\n\n## Launch configuration still required

1. Review and apply the migrations to the Supabase project only after explicit production approval.
2. Review the included storage-bucket migration; it creates a public-read logo bucket with authenticated owner-folder writes and a 2 MB MIME allowlist. Confirm the bucket and policies against the actual Supabase Storage configuration before applying.
3. Implement customer registration/login, shop profile editor, logo upload, public shop profile, both branded QR layouts, QR downloads, scan analytics, and owner-only administration.
4. Add a canonical public-origin setting and redirect rules for domain migration.
5. Decide paid-plan prices and payment-provider flow before enabling paid checkout. Free registration can be tested without activating paid plans.

## Important payment rule

A UPI QR or UPI deep link only opens a payment app. It is not proof that a payment succeeded. Paid features must be activated only after server-side verification of the payment provider's signed webhook or verified transaction status.

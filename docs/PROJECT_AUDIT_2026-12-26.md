# BABA'S CYBER CAFE — Project Engineering & Production Audit

**Audit date:** 26 December 2026  
**Repository:** `cybercafe90/cybercafe12`  
**Production domain:** `https://babacybercafe.in`  
**Production stack:** React 19, Vite, TypeScript, React Router, Supabase, Cloudflare Pages and Razorpay

## Executive summary

The application is a multi-portal digital service platform built on React/Vite, not Next.js. The production deployment and Smart Shop QR fresh-onboarding database migration are complete. The new onboarding flow preserves existing customer accounts, usernames, payment/subscription history, QR identity, scan history and audit history. Existing suspended/unpublished shop profiles remain untouched until their owners explicitly submit new details.

The audit also found and corrected a production configuration mismatch in the public QR scan function: the deployed function had JWT verification enabled while its public endpoint source and repository configuration require it disabled. The function is now active at version 3 with gateway JWT verification disabled.

The full customer lifecycle is **not yet certified end-to-end**. Email delivery, a controlled Razorpay test payment/webhook, customer onboarding and public QR publication still require real controlled acceptance tests. Do not use real customer payments for testing.

## 1. Architecture reviewed

| Layer | Implementation |
|---|---|
| Web frontend | React 19 + Vite + TypeScript + React Router |
| Hosting/CDN | Cloudflare Pages |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| Files | Supabase Storage |
| Server-side operations | Supabase Edge Functions and PostgreSQL RPCs |
| Payments | Razorpay checkout and signed webhook |
| Email | Resend |
| Tests | ESLint, TypeScript/Vite build, Playwright, Deno Edge tests, Supabase local migration/RLS rehearsal |

The repository is organized into separate public, customer and admin portals. The inspected route set includes public services, application/track flows, customer dashboards, insurance, print, grievance/feedback, instant API services and Smart Shop QR.

## 2. Production release completed

- PR #193 merged to `main`.
- Main commit: `ebd9d2496f04ad5bb5ad5afe371d42076dc84cf6`.
- Supabase migration `smart_shop_fresh_onboarding_reset` applied and recorded.
- Cloudflare production deployment: `ccec7653-cdc6-4fb4-93ec-ba1a7ec082e3`.
- Production deployment URL: `https://ccec7653.babacybercafe.pages.dev`.
- Cloudflare deployment aliases include `https://babacybercafe.in` and `https://www.babacybercafe.in`.
- Main deployment workflow passed dependency audit, npm audit, lint, production build, Playwright E2E, Edge tests and Edge type checks.
- The Supabase local migration/RLS rehearsal and security-branch checks passed for the release branch.

## 3. Smart Shop QR fixes

### Registration and fresh onboarding

- Existing owners with a suspended or archived unpublished profile can sign in and submit fresh shop details.
- The old profile is snapshotted into `public.shop_profile_revisions` before the row is reused, in the same transaction.
- The existing shop UUID and stable QR slug are preserved.
- Refreshed profiles return to Free placeholder / `pending_payment` / unpublished.
- Active or published profiles cannot be overwritten through this route.
- Phone number normalization was corrected to remove spaces, parentheses and hyphens consistently.
- Passwords remain in Supabase Auth; welcome email uses a secure one-time password setup link, never plaintext password.

### Data preservation verified

| Production record | Count at audit | Result |
|---|---:|---|
| Shop profiles | 2 | Preserved |
| Published shops | 0 | No old public listing |
| Suspended/unpublished shops | 2 | Eligible for owner-initiated refresh |
| Username mappings | 1 | Preserved |
| QR scan events | 1 | Preserved |
| Shop payment orders | 0 | No rows removed |
| Shop subscriptions | 0 | No rows removed |
| Archived revisions | 0 | Expected; no profile has been refreshed yet |

No customer shop profile was deleted or reset by the deployment.

### Private archive permissions

Production checks confirmed:
- RLS is enabled on `shop_profile_revisions`.
- anon cannot SELECT the archive.
- authenticated cannot SELECT the archive.
- service_role can SELECT the archive.
- anon and authenticated cannot execute `complete_smart_shop_registration`.
- service_role can execute the registration RPC.
- The RPC is SECURITY DEFINER with an empty search_path.

## 4. QR analytics configuration correction

The deployed `shop-scan` function previously had `verify_jwt=true`, despite the public scan endpoint requiring public invocation and the repository config specifying `verify_jwt=false`.

Corrected production deployment:
- Function: `shop-scan`
- Active version: 3
- Gateway JWT verification: false
- Source validation: slug format, published/active shop lookup and allowed browser origins
- Visitor identifier: daily HMAC of proxy-derived IP and India-local day; raw IP and user-agent are not persisted

This setting is appropriate because the function does not expose private shop rows and uses the service role only to write a deduplicated scan event. The function must still be tested with a real published test shop and a normal anonymous browser.

## 5. Supabase security advisor review

### Private RLS tables

The advisor reported 18 tables with RLS enabled but no policies. This can be correct for backend-only tables. A direct privilege audit confirmed that anon and authenticated have no SELECT or INSERT privileges on the listed tables, including the new profile archive and private username mapping. These findings are not treated as data leaks.

### SECURITY DEFINER warnings

The advisor flagged public/authenticated access to selected SECURITY DEFINER functions. The definitions were inspected:
- `get_public_shop_profile` returns an explicit public allowlist only for active, published, consented shops with a current paid subscription.
- `admin_update_shop_plan_price` and `admin_update_shop_plan_features` call `private.is_owner()` before changes.
- `admin_site_traffic_overview` checks authenticated owner access before returning admin metrics.
- `track_site_visit` validates IDs, page path, event type and traffic source, and excludes owner/admin/agent accounts.

These functions need continued regression coverage. Public traffic tracking can be spammed with arbitrary client-generated visitor/session IDs; add rate limiting or move the write behind a rate-limited Edge Function before large campaigns.

### Authentication warnings

Supabase reports leaked-password protection disabled and insufficient MFA options. Leaked-password protection should be enabled in Auth settings after testing signup/password-reset compatibility. Customer MFA should remain consistent with the business requirement to avoid OTP/MFA prompts in the customer journey. Owner/admin accounts should have a separate stronger protection policy where feasible; do not silently force customer MFA.

### Performance advisor findings

The advisor identified three foreign keys without covering indexes and one pair of identical unique indexes on `shop_profiles(owner_id)`. A follow-up migration was prepared to:
- Add indexes for `instant_api_test_promotions.service_slug`.
- Add indexes for `shop_service_requests.assigned_to` and `created_by`.
- Remove the redundant `shop_profiles_owner_id_uidx`, retaining `shop_profiles_one_shop_per_owner_uidx`.

This is a performance-only schema adjustment. It is in PR #194 and is not yet represented as a production change until that PR's checks pass and it is merged/deployed.

The advisor also reports multiple permissive policies and 47 unused indexes. Do not drop unused indexes based on a low-traffic sample; policy consolidation should be separately regression-tested.

## 6. Current automated test coverage and limitations

The production main-branch workflow passed:
- npm dependency audit and production npm audit
- ESLint
- TypeScript/Vite production build
- Playwright desktop/mobile E2E suite
- Deno Edge tests
- Deno Edge type checks
- Supabase local migration and RLS rehearsal

The existing Smart Shop Playwright spec currently checks route resolution, missing/unpublished public profile fail-closed behavior and the admin portal's unconfigured state. It does **not** automate the full customer signup/email/payment journey. The new PR #194 adds pgTAP assertions for private archive RLS and service-role permissions, plus corrected production operations documentation and the performance migration.

A direct HTTP smoke test from the audit runtime could not resolve the public domain due to DNS/network restrictions in that runtime. Cloudflare's API confirms the production deployment succeeded and that the deployment aliases include the custom domains; this is not the same as a browser test from an ordinary customer network.

## 7. Remaining acceptance checklist

These require controlled customer/provider interaction or dashboard configuration and are not safe to fake:

1. Verify Resend sender configuration and deliver a real test welcome email.
2. Register a dedicated test account; verify email confirmation, username claim, login and recovery.
3. Test an existing suspended shop owner completing fresh onboarding; confirm an archive snapshot is created and the slug is retained.
4. Run Razorpay test-mode checkout and confirm webhook signature verification, idempotency, subscription activation and publication.
5. Verify public QR page, QR scan analytics, and unpublished-shop exclusion using a published test shop.
6. Enable leaked-password protection in Supabase Auth settings after compatibility testing.
7. Decide and configure a stronger owner/admin MFA policy without adding customer OTP prompts.
8. Add rate limiting for public site-traffic tracking.
9. Complete device-level Android/iOS camera and A4 print tests.
10. Verify provider secrets through successful tests; secret values are intentionally not visible in management listings.

## 8. Release decision

**Smart Shop fresh-onboarding code, database migration, QR scan gateway setting and main production deployment: completed.**

**Whole-platform customer acceptance: pending.** The remaining items depend on real email/payment credentials, customer-device testing and Auth dashboard settings. Do not describe the whole platform as fully production-certified until those tests pass.

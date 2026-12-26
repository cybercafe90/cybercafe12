# Production Readiness Audit — 2026-11-29

Repository: `cybercafe90/cybercafe12`  
Production branch: `main`  
Production website: https://babacybercafe.in  
Supabase project: `dyzyfugxzsdvboxerbxv`

## Scope and evidence

This is a read-only baseline captured on 2026-11-29 from the connected GitHub and Supabase project integrations. No production code, database records, Supabase settings, Edge Functions, secrets, or Cloudflare configuration were changed during this baseline.

## Confirmed architecture

- React 19, TypeScript 6, Vite 8 and React Router 7.
- Supabase PostgreSQL, Auth, private Storage and Edge Functions.
- Cloudflare Pages deployment from GitHub `main`.
- Existing scripts: `lint`, `build`, Playwright E2E, Edge Function tests and Deno type checks.
- Existing workflows include Cloudflare Pages deployment, dependency audit, security-branch verification and weekly public-domain reachability checks.

## Confirmed findings

### Service catalogue — high priority

Live database query returned:
- 17 service categories.
- 56 service records: 55 active and 1 inactive.
- All 56 records have an empty `required_documents` array.
- All 56 records have a null/empty `official_url`.
- Seven categories currently contain service records; ten categories have no populated service records.

The repository has a separate `src/serviceRequirements.ts` fallback checklist for a limited number of services. It does not replace a complete, authority-verified checklist for all active database records. Do not bulk-fill documents or official URLs from assumptions. Each checklist and URL must be checked against the relevant official department source and marked with a verification date.

### Identity and authorization — high priority

- `public.user_roles` currently contains one role row: one owner.
- No admin, agent or citizen role rows were found.
- Existing RLS policies are predominantly owner-scoped for administrative records. Public catalogue reads are enabled for active categories/services.
- Customer tracking and submissions are routed through Edge Functions using the service role. Their rate limiting, ownership checks, output minimization and error paths need action-by-action testing.
- Do not add role rows or broaden RLS policies until the intended operational permissions and assignment model are reviewed.

### Edge Functions — review required

The live project reports 32 active Edge Functions. Some functions have `verify_jwt=false`; this is not by itself proof of a vulnerability because public submission endpoints and provider webhooks can require public invocation. Each function must be checked for its own authentication, signature verification, rate limits, authorization, input validation and data minimization.

The live project still reports the retired `api-express-gateway` and four retired Investigation endpoints as active deployments. Their repository/database references and secret dependencies must be confirmed before any deletion. No function or secret was deleted.

### Existing customer safeguards

- Application submission validates service/category against active database records and has a rate limit.
- Application tracking requires both the tracking reference and registered mobile, applies rate limits and returns customer-visible remarks/documents only.
- Grievance submission/tracking use reference + registered mobile and rate limiting.
- Application document links are short-lived signed URLs and only returned for approved/completed statuses when marked customer-visible.
- The README states that customer application submission does not accept file uploads; owner-side document sharing is used.
- The repository's E2E suite already checks public navigation, service search, tracking entry points, mobile overflow, floating contact controls, insurance and retired Investigation route handling.

These are code-level observations, not proof that every production journey has passed an end-to-end test.

## Remediation plan and acceptance criteria

1. **Backup and change safety**
   - Create a verified full Git mirror backup including branches/tags/history.
   - Capture database schema and a protected backup of required data.
   - Verify restore procedures before destructive changes.

2. **Catalogue completeness**
   - Review all 56 service records.
   - Add department-specific document checklists only after official-source verification.
   - Add official URLs with verification date and source label.
   - Populate missing departments only after confirming actual service availability, workflow and eligibility.
   - Keep service assistance fees separate from government fees and third-party charges.

3. **Authorization**
   - Define Owner/Admin/Agent/Citizen permissions.
   - Enforce server-side checks in Edge Functions and least-privilege RLS.
   - Add agent-to-application assignment and customer-owned data rules only after tests prove isolation.
   - Add audit records for sensitive owner/admin actions.

4. **Payments and documents**
   - Test successful, failed, pending, duplicate and refunded payment scenarios.
   - Verify provider signatures and idempotency.
   - Test private bucket access, signed URL expiry and document deletion/retention.
   - Never treat a customer UTR claim or untrusted SMS as proof of settlement.

5. **Customer experience**
   - Test every public route at mobile and desktop widths.
   - Verify tracking milestones, timestamps, status explanations and notifications.
   - Improve service search, document checklists, FAQs and official department links.
   - Preserve independent Ask Assistant and WhatsApp controls on opposite sides.

6. **Operations and observability**
   - Provide an owner dashboard for applications, queues, payments, refunds, grievances, print jobs and instant API requests.
   - Verify notification delivery and failure visibility.
   - Keep free-tier limits visible and avoid introducing paid infrastructure without approval.

7. **Release**
   - Run lint, build, E2E, Edge tests and Deno checks.
   - Review database migrations and rollback path.
   - Deploy from a reviewed pull request and verify production journeys after deployment.

## Explicitly not changed

- No production deployment or merge to `main`.
- No database schema/data mutation.
- No role assignment or RLS policy changes.
- No payment, refund, Auth or MFA setting changes.
- No Edge Function deletion or redeployment.
- No secret retrieval, rotation or deletion.
- No new paid service or provider integration.

## Current limitation

A fresh public-site browser fetch was not available during this audit. Repository tests and source inspection are not substitutes for a real authenticated browser test of customer and owner journeys. Production readiness must remain conditional until those tests pass.

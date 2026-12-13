# Instant API provider setup

The Instant API catalogue and provider credentials are separate. The customer-facing website must call a Supabase Edge Function; it must never call the provider directly.

## Eight services and separate Supabase secrets

The eight configured provider credentials are:

| Service | Supabase Edge Function secret | Provider endpoint | Method |
|---|---|---|---|
| Voter Mobile Link | `INSTANT_API_VOTER_MOBILE_LINK_KEY` | `/api/voter-mobile-link.php` | POST |
| Aadhaar to PAN | `DEVLOPER_API_KEY` | `/api/v1/aadhaar_to_pan.php` | POST |
| PAN Verification | `INSTANT_API_PAN_VERIFICATION_KEY` | `/api/pan-verification.php` | GET |
| Mobile Number Details | `INSTANT_API_NUMBER_DETAILS_KEY` | `/api/number-details.php` | GET |
| Vehicle RC PDF | `DEVLOPER_API_KEY` | `https://dip.salmacyber.shop/api/v1/rc_pdf.php` | Not verified — disabled |
| Vahan to Mobile | `DEVLOPER_API_KEY` | `https://dip.salmacyber.shop/api/v1/vahan_to_mobile.php` | GET |
| DL HD PDF | `DEVLOPER_API_KEY` | `/api/v1/dl_pdf.php` | POST |
| Voter Status | `INSTANT_API_VOTER_STATUS_KEY` | `/api/voter-status.php` | GET |

Provider host: `https://api.smmtopserver.shop`.

The six SMM Top Server services use their own individual SMM secrets. DEVLOPER uses the shared `DEVLOPER_API_KEY` secret for its documented and inventoried endpoints. Every key must be read with `Deno.env.get()` inside the server-side Edge Function only. The gateway's encrypted order/result storage will also require one additional independent secret named `INSTANT_API_DATA_ENCRYPTION_KEY` (at least 32 random characters). This is an encryption key, not a provider API key; add it to Supabase Edge Function Secrets before enabling encrypted request/result retention. For Voter Mobile Link, Aadhaar to PAN, PAN Details, Learner Licence PDF and Driving Licence PDF, the Developer API uses an `api_key` form parameter in POST bodies; the gateway never puts those identifiers or keys in URLs. For PAN Verification, Vehicle RC PDF, DL HD PDF and Voter Status, the SMM Top Server specification uses a Bearer Authorization header. DEVLOPER Vahan to Mobile uses GET with `api_key` and `vrn` query parameters and returns `success: true`, `status: "200"`, `mobile`, and `application_no`. Its provider billing fields (`amount` and `balance_left`) are removed before customer delivery. Only this exact DEVLOPER hostname and path are allowlisted; other services remain on their existing provider adapter. Do not place a key in a URL that can be logged; construct and redact provider requests carefully.

Open [Supabase Edge Function Secrets](https://supabase.com/dashboard/project/dyzyfugxzsdvboxerbxv/functions/secrets) to manage values. Never paste secret values into GitHub, SQL, browser code, `VITE_*` variables, support messages or chat. Do not send secret values to anyone. Rotate any key that has been exposed.

## Current catalogue prices

| Service | Customer price | Provider cost reference |
|---|---:|---:|
| Voter Mobile Link | ₹80 | ₹13 |
| Aadhaar to PAN | ₹50 | ₹10 |
| PAN Verification | ₹60 | ₹10 |
| Mobile Number Details | ₹70 | ₹7 |
| Vehicle RC PDF (DEVLOPER; disabled) | ₹1 test price | Not confirmed |
| Vahan to Mobile (DEVLOPER; disabled) | ₹1 test price | ₹6 |
| DL HD PDF | ₹87 | ₹7 |
| Voter Status | ₹40 | ₹5 |

These are the currently stored database values observed on 12 December 2026; the ₹1 DEVLOPER prices are test values and must not be used for customer activation. The owner Operations Centre displays customer price, provider cost and pre-fee margin, and provides guarded enable/disable controls. Endpoint paths and credential names are fixed by the server allowlist, not editable from the browser. Reconcile actual provider `cost_deducted` from successful responses; quoted cost is not proof of actual deduction. Gross margin excludes payment fees, taxes, refunds and operating costs.

## Payment and fulfilment safety requirements

The existing Razorpay integration is shared by other website services. Extend it carefully; do not create a second independent Razorpay credential or webhook flow. The server must verify captured payment status and amount with Razorpay before a provider request. A browser callback alone is not proof of payment.

Enforce one provider fulfilment per paid order using a database state transition / unique idempotency key. If a provider request times out after it may have charged, mark the order as `fulfillment_unknown` and reconcile it; do not blindly retry. If payment is captured but the service definitively fails, initiate an idempotent refund or create a visible owner refund task. Do not silently keep payment without delivering the service.

Validate all inputs server-side. Restrict requests to the fixed provider hosts and exact per-service allowlisted paths. Never accept arbitrary endpoints from a browser or database row without a matching server-side contract. Apply rate limits and a 30-second upstream timeout. Return only necessary result fields. Proxy PDF results through the backend; never expose provider URLs or base64 documents in logs.

Never log raw Aadhaar, PAN, EPIC, mobile, vehicle registration, driving licence number, date of birth, address, full upstream payload, PDF data or API keys. Store only the minimum data required, encrypt retained lookup inputs/results, hash any retrieval token and expire result access. Do not put personal data in query strings, analytics or URLs.

## Authorization and consent

All services remain disabled by default. Before enabling a service, verify provider authorization, the intended lawful purpose, explicit user consent, and applicable DPDP Act obligations. Do not enable lookup of personal information merely because an API key exists.

## Deployment boundary

The production Supabase `instant-api-gateway` is active at version 14 and includes the pre-payment endpoint/method/secret-name guard. The DEVLOPER Vahan and RC database rows were configured for inventory but remain disabled and unauthorised; the RC protocol is not verified. The newer owner diagnostics, guarded service controls and customer polling in this PR are branch-only and have not been deployed. Its migrations have not been applied through the GitHub release path. Merge and deploy only after all CI checks pass, then deploy the Edge Function and Cloudflare frontend as a coordinated release. Provider secrets stay in Supabase Edge Function Secrets; they do not belong in Cloudflare Pages build variables.


## DEVLOPER API — verified Vahan-to-Mobile contract

The supplied documentation confirms only this service so far: `GET https://dip.salmacyber.shop/api/v1/vahan_to_mobile.php` with `api_key` and a whitespace-free `vrn`. The shared credential secret is `DEVLOPER_API_KEY`, stored only in Supabase Edge Function Secrets. The sample response reports a provider charge of ₹6.00; the catalogue provider-cost reference is set to ₹6. The current database customer price is ₹1 (test-only), below the documented ₹6 provider charge. It is intentionally left unchanged and the service remains disabled; do not enable it until the owner sets a commercially viable customer price and completes legal/consent review. The service remains disabled and `authorization_verified=false` until provider authorization, lawful use, consent controls, and pricing are reviewed. The sample API key was exposed in a chat message and must be rotated before any test or deployment.


## DEVLOPER endpoint inventory (URLs supplied by owner)

The following endpoint URLs have been inventoried for a separate DEVLOPER provider workspace. They are not yet applied to existing service rows. The intended shared server-side secret name is `DEVLOPER_API_KEY`:

| Service slug | DEVLOPER endpoint |
|---|---|
| `vahan-to-mobile` | `/api/v1/vahan_to_mobile.php` |
| `voter-mobile-link` | `/api/v1/voter_mobile_link.php` |
| `aadhaar-to-pan` | `/api/v1/aadhaar_to_pan.php` |
| `pan-details` | `/api/v1/pan_details.php` |
| `driving-licence-hd-pdf` | `/api/v1/dl_pdf.php` |
| `learner-licence-pdf` | `/api/v1/ll_pdf.php` |
| `vehicle-rc-pdf` | `/api/v1/rc_pdf.php` |

Only the Vahan-to-Mobile method, parameters, query-key authentication, and JSON success shape have been confirmed by supplied documentation. For the other six endpoints (including the seven total rows above), obtain each API's HTTP method, required request fields, authentication placement, success/error examples, pending behaviour, and PDF format/size limits before implementing or enabling provider calls. The Vahan and RC rows are separately quarantined on DEVLOPER and disabled; other existing SMM service rows remain on their prior configuration. Do not perform a bulk provider cutover. A parallel provider setup must be reviewed before any other migration so existing working SMM services are not accidentally disabled or overwritten.

Admin workflow target: provider/service enablement, endpoint and protocol status, customer price (owner-controlled), provider cost (owner-only), health/latency/error monitoring, paid-order queue, processing/unknown/refund states, audit history, and test-mode checks. Do not expose provider keys, raw personal lookup inputs, provider wallet balance, or provider costs to customers or agent roles.


## Payment preflight guard (added in this change)

Before the gateway creates a Razorpay order, it validates the configured HTTPS host, exact endpoint path, HTTP method, and provider authentication contract against an explicit allowlist. A service with an unknown provider endpoint or incomplete DEVLOPER protocol is rejected before any Razorpay order is created, with a customer-safe message stating that no payment was taken. The same allowlist is enforced again immediately before any provider request. This prevents the previous failure mode where checkout was allowed but fulfilment later failed because the endpoint was not approved.

The DEVLOPER Vahan-to-Mobile contract is accepted only for the exact GET endpoint `/api/v1/vahan_to_mobile.php`, with the `DEVLOPER_API_KEY` Edge Function secret. The DEVLOPER RC PDF URL is inventoried but intentionally rejected until its exact method, request fields, authentication placement, and PDF response contract are confirmed. Existing SMM endpoints are checked against their documented paths and methods. Unknown providers and paths fail closed.

The existing three test orders from 12 December 2026 were paid before this guard existed. They remain reconciliation cases and must not be replayed automatically: the two Vahan requests and one RC PDF request have no provider order IDs and their recorded failure is the local host allowlist rejection. Verify/refund those captured payments through the owner-only reconciliation workflow; never charge the customer again.


## Required Edge Function environment configuration

The gateway preflight now checks the presence of these backend settings without returning their values:

- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`
- `INSTANT_API_DATA_ENCRYPTION_KEY` (minimum 32 characters; use a randomly generated high-entropy value)
- `TRACK_RATE_SECRET` (high-entropy random value)
- The exact per-service provider secret named in the catalogue row, including `DEVLOPER_API_KEY` for DEVLOPER Vahan/RC inventory.

Set or rotate these only in the Supabase Dashboard under Project → Edge Functions → Secrets. Never copy the values into GitHub, SQL migrations, client-side `VITE_*` variables or chat. The admin preflight shows only whether each required secret is present.

## Owner controls and safe activation

The API Operations Centre uses an owner-authenticated Edge Function action to show configuration readiness and enable/disable services. Disabling is allowed at any time. Enabling is rejected unless the endpoint/method/secret-name matches the server allowlist, the provider secret exists, provider authorization is verified, a confirmed provider cost exists, customer price exceeds provider cost, and backend/payment/encryption/rate-limit settings are present. This simple price check is a minimum gate, not a profit guarantee; payment fees and tax still need to be accounted for. No provider health ping is sent because it could incur a charge or expose personal data.

The customer portal retries payment verification after a transient browser/network failure using the same captured Razorpay payment reference, then polls order status. It does not replay provider requests for `processing` or `fulfillment_unknown` orders. Unknown outcomes require reconciliation; never ask a customer to pay again for the same order.


## DEVLOPER PAN Details — documented contract (branch-only)

The supplied PAN Details documentation confirms:
- Service slug: `pan-details`; endpoint: `https://dip.salmacyber.shop/api/v1/pan_details.php`.
- Method: GET; required query parameters: `api_key` and `pan`.
- Authentication uses the shared `DEVLOPER_API_KEY` Edge Function secret. No new credential is required.
- Input validation: uppercase 10-character PAN format `^[A-Z]{5}[0-9]{4}[A-Z]$`.
- Successful response: `status: "success"` with `data.pan.pan_number`, `name`, `dob`, `gender`, and `gender_label`.
- Provider cost reference: ₹4; proposed customer price: ₹50; gross margin before payment fees: ₹46.
- The adapter returns only the matching PAN, name, date of birth and normalized gender. Provider wallet/balance metadata is discarded.

The new customer form field, server-side input/result validator and Deno tests are staged on the PAN Details feature branch. The service configuration SQL is a review draft at `docs/instant-api/pan-details-service-config.sql`; it deliberately inserts/updates the service as disabled and `authorization_verified=false`. It has not been applied to any database.

**Privacy/activation blocker:** the documented contract sends both the PAN and API key in a GET query string. This can place personal data and credentials in upstream URL logs. The gateway itself does not log the URL or raw response, but the provider may. Ask the provider whether POST with a JSON or form body is supported before activation; do not silently change the documented GET contract. If GET is the only supported contract, complete a documented privacy and provider-log retention review before enabling the service.

The shared `DEVLOPER_API_KEY` applies to Developer API endpoints. Existing SMM Top Server services retain their existing credentials and adapters until each service is deliberately migrated and tested; no bulk cutover is included in this change.


## DEVLOPER Learner Licence PDF — documented contract (branch-only)

The supplied API documentation confirms:
- Service slug: `learner-licence-pdf`; endpoint: `https://dip.salmacyber.shop/api/v1/ll_pdf.php`.
- Method: GET; required query parameters: `api_key` and `idNumber` (Learner Licence application / ID number).
- Authentication uses the shared `DEVLOPER_API_KEY` Edge Function secret.
- Success requires `status: "success"`, `verification_status: "SUCCESS"`, and `data.ll.pdf_base64`.
- The returned `id_number` or `app_number` must match the submitted identifier. The adapter validates the PDF Base64 signature and size, and returns only the PDF plus the matching application identifier. Provider wallet/balance metadata is discarded.
- Provider cost reference: ₹6; customer price: ₹50; gross margin before payment fees: ₹44.
- Draft service SQL: `docs/instant-api/ll-pdf-service-config.sql`; it keeps the service disabled and `authorization_verified=false`. It has not been applied to any database.

**Privacy/activation blocker:** the documented GET contract places both the application identifier and API key in the upstream query string, which may be retained in provider URL/access logs. Ask the provider whether POST with a request body is supported. If GET is the only option, complete a documented privacy and provider-log retention review before activation. No provider call, secret change, database write, or deployment is included in this branch.


## DEVLOPER Driving Licence HD PDF — confirmed integration contract

- Service slug: `driving-licence-hd-pdf`; endpoint: `https://dip.salmacyber.shop/api/v1/dl_pdf.php`.
- Method: GET; query parameters: `api_key`, `dl_number`, and `dob` (DD-MM-YYYY).
- Credential: shared Supabase Edge Function secret `DEVLOPER_API_KEY`.
- Success must report `status: "success"`, top-level `verification_status: "SUCCESS"`, and `data.dl.dl_number`, `data.dl.dob`, `data.dl.pdf_base64`, and `data.dl.pdf_size`.
- The adapter checks that the returned DL number and DOB exactly match the submitted values, validates bounded Base64 and the decoded `%PDF-` signature, and discards provider balance metadata. Provider charge is retained only in the internal order result for reconciliation; the customer-safe response removes it.
- Provider cost reference: ₹6; customer price: ₹86; gross margin before payment fees: ₹80.
- The draft service configuration is `docs/instant-api/dl-pdf-service-config.sql`; it is disabled and `authorization_verified=false` until separately approved and tested.

**Privacy/activation blocker:** the provider's documented GET contract sends the DL number, date of birth and API key in the query string. Confirm POST support with the provider. If GET is the only supported method, document the provider's URL-log access/retention controls before activation. No provider call, secret update, database write, or deployment is part of this branch.


## Developer API — Voter Mobile Link

- Service slug: `voter-mobile-link`.
- Endpoint: `https://dip.salmacyber.shop/api/v1/voter_mobile_link.php`.
- Supported provider methods: GET and POST. Integration uses **POST** with `application/x-www-form-urlencoded` body to keep EPIC, mobile number and API key out of URL/access logs.
- Body fields: `api_key`, `epic` (10-character alphanumeric EPIC, uppercased), and `mobile` (10 digits).
- Shared server-side secret: `DEVLOPER_API_KEY`.
- Provider cost: ₹10 per hit. Customer selling price is intentionally not changed by this integration; preserve the existing service price until the owner approves any price change.
- Success must include `status: "success"`, `verification_status: "SUCCESS"`, and `data.voter.epic`, `data.voter.mobile`. The adapter requires exact EPIC and mobile match with the submitted values before reporting success.
- Customer output includes the verified EPIC/mobile and the provider's name/state/message fields when present. Provider wallet balances and provider metadata are not exposed to the customer. Actual provider charge is retained only for internal reconciliation.
- Service remains disabled/unverified in the draft configuration until provider credential, authorization, and price/margin checks are completed.

**Privacy:** the provider supports POST, so this integration deliberately avoids sending voter identifiers or the API key in the URL query string. The customer portal still requires consent and lawful-purpose confirmation.


## DEVLOPER Aadhaar-to-PAN — confirmed contract (branch-only)

- Service slug: `aadhaar-to-pan`; endpoint: `https://dip.salmacyber.shop/api/v1/aadhaar_to_pan.php`.
- Documented method: GET; required query parameters: `api_key` and `aadhaar_number` (12 digits).
- Credential: shared Supabase Edge Function secret `DEVLOPER_API_KEY`; no new secret is required.
- Input is validated server-side for 12 digits and the Aadhaar Verhoeff checksum before payment is created.
- Success requires `status: "success"`, exact matching `data.aadhaar_to_pan.aadhaar_number`, `linked: true`, and a valid 10-character PAN format. A mismatched Aadhaar, unlinked result, malformed PAN or non-success response is rejected.
- Provider sample charge: ₹3.50. Existing customer price remains ₹50; gross difference is ₹46.50 before payment fees, taxes, refunds and operating costs. The configuration draft records provider cost ₹3.50 and does not change customer price.
- Provider `_meta` balances are discarded. Actual `_meta.charged` is retained only for internal reconciliation; customer output contains only the verified result fields.
- Draft configuration: `docs/instant-api/aadhaar-to-pan-service-config.sql`. It keeps the service disabled and `authorization_verified=false`; it is not applied to any database.

**Privacy/activation blocker:** the only documented method is GET, placing Aadhaar and the API key in the upstream query string. The gateway does not log the request URL or raw response, but upstream provider/proxy logs may retain them. Ask the provider to confirm POST support and, if unavailable, document access controls, retention and deletion for URL/access logs before activation. This service handles Aadhaar and PAN data; require explicit consent and a lawful purpose, minimize retention, and do not expose raw identifiers in analytics or logs. No provider call, secret change, database write, merge or production deployment is included in this branch.


## Developer API privacy transport confirmation

The provider has confirmed that GET and POST are both supported. The gateway deliberately uses form-encoded POST for Aadhaar-to-PAN, PAN Details, Learner Licence PDF, Driving Licence PDF and Voter Mobile Link so Aadhaar, PAN, licence identifiers, date of birth, EPIC, mobile numbers and the shared API key do not appear in URL query strings. The server allowlist requires POST for these four Developer API services. Existing SMM routes remain on their separately verified contracts.

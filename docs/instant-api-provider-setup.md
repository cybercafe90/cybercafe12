# Instant API provider setup

The Instant API catalogue and provider credentials are separate. The customer-facing website must call a Supabase Edge Function; it must never call the provider directly.

## Eight services and separate Supabase secrets

The eight configured provider credentials are:

| Service | Supabase Edge Function secret | Provider endpoint | Method |
|---|---|---|---|
| Voter Mobile Link | `INSTANT_API_VOTER_MOBILE_LINK_KEY` | `/api/voter-mobile-link.php` | POST |
| Aadhaar to PAN | `INSTANT_API_AADHAAR_TO_PAN_KEY` | `/api/aadhaar-to-pan.php` | GET |
| PAN Verification | `INSTANT_API_PAN_VERIFICATION_KEY` | `/api/pan-verification.php` | GET |
| Mobile Number Details | `INSTANT_API_NUMBER_DETAILS_KEY` | `/api/number-details.php` | GET |
| Vehicle RC PDF | `INSTANT_API_VEHICLE_RC_PDF_KEY` | `/api/rc-pdf.php` | GET |
| Vahan to Mobile | `DEVLOPER_API_KEY` | `https://dip.salmacyber.shop/api/v1/vahan_to_mobile.php` | GET |
| DL HD PDF | `INSTANT_API_DRIVING_LICENCE_HD_PDF_KEY` | `/api/dl-hd-pdf.php` | GET |
| Voter Status | `INSTANT_API_VOTER_STATUS_KEY` | `/api/voter-status.php` | GET |

Provider host: `https://api.smmtopserver.shop`.

All eight provider secrets are independent. The API key must be read with `Deno.env.get()` inside the server-side Edge Function only. The gateway's encrypted order/result storage will also require one additional independent secret named `INSTANT_API_DATA_ENCRYPTION_KEY` (at least 32 random characters). This is an encryption key, not a provider API key; add it to Supabase Edge Function Secrets before enabling encrypted request/result retention. For Voter Mobile Link, Aadhaar to PAN and Mobile Number Details, the SMM Top Server specification uses an `api_key` form/query parameter. For PAN Verification, Vehicle RC PDF, DL HD PDF and Voter Status, the SMM Top Server specification uses a Bearer Authorization header. DEVLOPER Vahan to Mobile uses GET with `api_key` and `vrn` query parameters and returns `success: true`, `status: "200"`, `mobile`, and `application_no`. Its provider billing fields (`amount` and `balance_left`) are removed before customer delivery. Only this exact DEVLOPER hostname and path are allowlisted; other services remain on their existing provider adapter. Do not place a key in a URL that can be logged; construct and redact provider requests carefully.

Open [Supabase Edge Function Secrets](https://supabase.com/dashboard/project/dyzyfugxzsdvboxerbxv/functions/secrets) to manage values. Never paste secret values into GitHub, SQL, browser code, `VITE_*` variables, support messages or chat. Do not send secret values to anyone. Rotate any key that has been exposed.

## Current catalogue prices

| Service | Customer price | Provider cost reference |
|---|---:|---:|
| Voter Mobile Link | ₹80 | ₹13 |
| Aadhaar to PAN | ₹50 | ₹10 observed in sample response; earlier quote was ₹9 |
| PAN Verification | ₹60 | ₹10 |
| Mobile Number Details | ₹70 | ₹7 observed in sample response; earlier quote was ₹6 |
| Vehicle RC PDF | ₹90 | ₹10 |
| Vahan to Mobile | ₹150 | ₹10 |
| DL HD PDF | ₹50 | ₹7 |
| Voter Status | ₹40 | ₹5 |

The owner portal must retain editable provider costs and customer prices. Reconcile actual provider `cost_deducted` from successful responses; quoted cost is not proof of actual deduction. Gross margin excludes payment fees, taxes, refunds and operating costs.

## Payment and fulfilment safety requirements

The existing Razorpay integration is shared by other website services. Extend it carefully; do not create a second independent Razorpay credential or webhook flow. The server must verify captured payment status and amount with Razorpay before a provider request. A browser callback alone is not proof of payment.

Enforce one provider fulfilment per paid order using a database state transition / unique idempotency key. If a provider request times out after it may have charged, mark the order as `fulfillment_unknown` and reconcile it; do not blindly retry. If payment is captured but the service definitively fails, initiate an idempotent refund or create a visible owner refund task. Do not silently keep payment without delivering the service.

Validate all inputs server-side. Restrict requests to the fixed provider host and the eight documented paths. Apply rate limits and a 30-second upstream timeout. Return only necessary result fields. Proxy PDF results through the backend; never expose provider URLs or base64 documents in logs.

Never log raw Aadhaar, PAN, EPIC, mobile, vehicle registration, driving licence number, date of birth, address, full upstream payload, PDF data or API keys. Store only the minimum data required, encrypt retained lookup inputs/results, hash any retrieval token and expire result access. Do not put personal data in query strings, analytics or URLs.

## Authorization and consent

All services remain disabled by default. Before enabling a service, verify provider authorization, the intended lawful purpose, explicit user consent, and applicable DPDP Act obligations. Do not enable lookup of personal information merely because an API key exists.

## Deployment boundary

This PR is a draft. Its SQL migration is not applied to production, its Edge Function is not deployed, and customer lookups are not live. After code review, CI, sandbox payment tests, provider test calls and owner approval, the migration and function can be deployed as a separate controlled release. Provider secrets stay in Supabase Edge Function Secrets; they do not belong in Cloudflare Pages build variables.


## DEVLOPER API — verified Vahan-to-Mobile contract

The supplied documentation confirms only this service so far: `GET https://dip.salmacyber.shop/api/v1/vahan_to_mobile.php` with `api_key` and a whitespace-free `vrn`. The shared credential secret is `DEVLOPER_API_KEY`, stored only in Supabase Edge Function Secrets. The sample response reports a provider charge of ₹6.00; the catalogue provider-cost reference is set to ₹6. The current customer price is not changed by this integration. The service remains disabled and `authorization_verified=false` until provider authorization, lawful use, consent controls, and pricing are reviewed. The sample API key was exposed in a chat message and must be rotated before any test or deployment.


## DEVLOPER endpoint inventory (URLs supplied by owner)

The following endpoint URLs have been inventoried for a separate DEVLOPER provider workspace. They are not yet applied to existing service rows. The intended shared server-side secret name is `DEVLOPER_API_KEY`:

| Service slug | DEVLOPER endpoint |
|---|---|
| `vahan-to-mobile` | `/api/v1/vahan_to_mobile.php` |
| `voter-mobile-link` | `/api/v1/voter_mobile_link.php` |
| `aadhaar-to-pan` | `/api/v1/aadhaar_to_pan.php` |
| `pan-verification` | `/api/v1/pan_details.php` |
| `driving-licence-hd-pdf` | `/api/v1/dl_pdf.php` |
| `learner-licence-pdf` | `/api/v1/ll_pdf.php` |
| `vehicle-rc-pdf` | `/api/v1/rc_pdf.php` |

Only the Vahan-to-Mobile method, parameters, query-key authentication, and JSON success shape have been confirmed by supplied documentation. For the other six endpoints (including the seven total rows above), obtain each API's HTTP method, required request fields, authentication placement, success/error examples, pending behaviour, and PDF format/size limits before implementing or enabling provider calls. No migration changes existing SMM service rows at this stage. A parallel provider setup must be designed and reviewed before any cutover, so existing working SMM services are not accidentally disabled or overwritten.

Admin workflow target: provider/service enablement, endpoint and protocol status, customer price (owner-controlled), provider cost (owner-only), health/latency/error monitoring, paid-order queue, processing/unknown/refund states, audit history, and test-mode checks. Do not expose provider keys, raw personal lookup inputs, provider wallet balance, or provider costs to customers or agent roles.


## Payment preflight guard (added in this change)

Before the gateway creates a Razorpay order, it validates the configured HTTPS host, exact endpoint path, HTTP method, and provider authentication contract against an explicit allowlist. A service with an unknown provider endpoint or incomplete DEVLOPER protocol is rejected before any Razorpay order is created, with a customer-safe message stating that no payment was taken. The same allowlist is enforced again immediately before any provider request. This prevents the previous failure mode where checkout was allowed but fulfilment later failed because the endpoint was not approved.

The DEVLOPER Vahan-to-Mobile contract is accepted only for the exact GET endpoint `/api/v1/vahan_to_mobile.php`, with the `DEVLOPER_API_KEY` Edge Function secret. The DEVLOPER RC PDF URL is inventoried but intentionally rejected until its exact method, request fields, authentication placement, and PDF response contract are confirmed. Existing SMM endpoints are checked against their documented paths and methods. Unknown providers and paths fail closed.

The existing three test orders from 12 December 2026 were paid before this guard existed. They remain reconciliation cases and must not be replayed automatically: the two Vahan requests and one RC PDF request have no provider order IDs and their recorded failure is the local host allowlist rejection. Verify/refund those captured payments through the owner-only reconciliation workflow; never charge the customer again.

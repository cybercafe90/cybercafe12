# Instant API — Developer API provider configuration

The production Instant API gateway routes provider requests only through the approved Developer API host. The customer website never calls the provider directly. Provider credentials remain in Supabase Edge Function Secrets and are read only by the server-side gateway.

## Approved Developer API endpoint inventory

Shared Supabase Edge Function secret: `DEVLOPER_API_KEY`.

| Service slug | Endpoint path | Gateway method | Status |
|---|---|---|---|
| `voter-mobile-link` | `/api/v1/voter_mobile_link.php` | POST form body | Configured; provider authorization/live test pending |
| `aadhaar-to-pan` | `/api/v1/aadhaar_to_pan.php` | POST form body | Configured; provider authorization/live test pending |
| `pan-details` | `/api/v1/pan_details.php` | POST form body | Configured; provider authorization/live test pending |
| `learner-licence-pdf` | `/api/v1/ll_pdf.php` | POST form body | Configured; provider authorization/live test pending |
| `driving-licence-hd-pdf` | `/api/v1/dl_pdf.php` | POST form body | Configured; provider authorization/live test pending |
| `vahan-to-mobile` | `/api/v1/vahan_to_mobile.php` | GET | Configured; authorization and pricing review pending |
| `vehicle-rc-pdf` | `/api/v1/rc_pdf.php` | GET query | Contract documented: `vehicle_number`, optional `type=chip|nonchip`; PDF at `data.rc_pdf.pdf_base64`; ₹7 cost; remains disabled pending synthetic live test |

The provider confirmed GET and POST support for Aadhaar-to-PAN, PAN Details, Learner Licence PDF and Driving Licence PDF. The gateway uses POST form bodies for these services to keep personal identifiers and the API key out of URL query strings. Voter Mobile Link also uses POST. Vahan-to-Mobile uses the documented GET contract with `api_key` and `vrn`; its provider billing fields are stripped from customer output.

Vehicle RC PDF contract supplied by the owner: GET with `api_key`, required `vehicle_number`, and optional `type` (`chip` or `nonchip`, default `nonchip`). Success is `status: "success"`; the PDF is Base64 at `data.rc_pdf.pdf_base64`, with `pdf_size`; provider charge is reported as `_meta.charged` and the documented reference is ₹7. The gateway validates the PDF signature, caps the response size, strips billing metadata from customer output, and records actual provider charge internally. It remains disabled until a provider-approved synthetic live test and authorization review are complete.

## Retired catalogue services

The previous catalogue entries for `pan-verification`, `number-details` and `voter-status` do not have matching replacement endpoint URLs in the supplied Developer API inventory. They are disabled and unconfigured. Do not map them to unrelated endpoints or invent request/response contracts. Add them back only after the provider supplies exact endpoint documentation.

## Security and fulfilment requirements

- The browser calls only the Supabase Edge Function. It never receives `DEVLOPER_API_KEY`, a provider URL, provider wallet balance, provider cost or raw upstream error.
- All provider hosts and exact paths are hard-coded in the gateway allowlist. The browser and database cannot introduce arbitrary outbound URLs.
- Aadhaar, PAN, licence, EPIC, mobile and vehicle identifiers are validated server-side. Use explicit consent and a lawful purpose before any personal-data lookup.
- Do not log raw identifiers, date of birth, provider URLs with query strings, API keys, PDF base64 or full upstream payloads.
- Use bounded upstream timeouts and response sizes. Validate returned identifiers against the submitted identifiers. Validate PDF base64 and the decoded PDF signature before fulfilment.
- Verify captured Razorpay payment and exact amount server-side before calling the provider. Enforce one provider fulfilment per paid order. Do not blindly retry timeouts that may have charged the provider.
- If a provider result is uncertain, mark the order for owner reconciliation. If a captured payment definitively fails, create or process an idempotent refund through the existing Razorpay workflow.
- Provider cost and actual deduction are owner-only. Remove provider balance and billing metadata from customer responses.
- Keep every service disabled until the shared secret is present, provider authorization is verified, the provider response is tested with provider-approved synthetic data, lawful-purpose/consent checks are in place, provider cost is confirmed, and the customer price clears payment fees and operating margin.

## Price and activation notes

Stored catalogue prices remain owner-controlled and are not automatically changed by this migration. Documented provider-cost references currently available are: Aadhaar-to-PAN ₹3.50, PAN Details ₹4, Learner Licence PDF ₹6, Driving Licence PDF ₹6, Voter Mobile Link ₹10 and Vahan-to-Mobile ₹6. Confirm current live provider deductions before activation. RC PDF cost is unknown. Vahan-to-Mobile currently has a ₹1 test selling price, below the ₹6 provider-cost reference, so it remains disabled pending an owner-approved price correction.

## Supabase secret cleanup

After the Developer API-only gateway and database migration are deployed and verified, remove the retired provider-specific secrets from Supabase Edge Function Secrets. Keep `DEVLOPER_API_KEY`, payment credentials, encryption keys and rate-limit secrets. Secret values must never be placed in GitHub, SQL, browser variables or chat. Historical migration files are retained as immutable audit history; they are not active provider configuration.

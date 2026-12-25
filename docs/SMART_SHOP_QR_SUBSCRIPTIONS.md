# Smart Shop QR subscriptions

## Approved catalogue

All amounts are in INR.

| Product | Price | Term |
| --- | ---: | --- |
| Free | ₹0 | No expiry |
| Basic | ₹299 | 365 days |
| Starter | ₹499 | 365 days |
| Pro | ₹999 | 365 days |
| Business | ₹1,999 | 365 days |
| Optional monthly servicing | ₹99 | 30 days |

The monthly servicing add-on is independent of the annual plan, prepaid for 30 days, and does not auto-renew. Its expiry must never disable the shop profile or permanent QR.

## Payment flow

- The owner must be authenticated and the shop must belong to that user.
- The browser sends only the shop ID, purchase type and plan code.
- `smart-shop-checkout` fetches the active price from `shop_plans`; client-supplied prices are ignored.
- Razorpay order creation uses the existing `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` project secrets.
- The existing `razorpay-webhook` endpoint verifies the Razorpay HMAC signature and routes captured Smart Shop orders to `activate_shop_payment`.
- The SQL function checks order ID, captured payment ID, amount and currency, then activates the annual plan or the separate monthly servicing period in one database transaction.
- The browser's checkout callback is only a UX signal. It never activates a plan; the UI reads the server-written order status.
- Pending order reuse and rate limits reduce duplicate order creation and payment abuse.

## Required production configuration

1. Keep `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` configured in Supabase project secrets.
2. Keep `RAZORPAY_WEBHOOK_SECRET` configured for the existing Razorpay webhook.
3. In Razorpay Dashboard, ensure the existing webhook URL points to the deployed `razorpay-webhook` Edge Function and includes the `payment.captured` event.
4. Deploy the SQL migration before deploying the checkout and webhook functions.
5. Deploy `smart-shop-checkout` with JWT verification enabled; keep `razorpay-webhook` public at the platform gateway because it authenticates with the Razorpay HMAC signature.
6. Test with a small Razorpay test-mode payment before enabling live paid purchases for customers. The checkout is manual-renewal only; no automatic charges are created.

## Rollout guardrails

- Do not activate paid access from a frontend callback or a UPI deep link.
- Do not expose Razorpay secret credentials to the browser.
- Do not make a paid plan purchase mandatory for shop registration.
- Do not cancel the permanent QR when monthly servicing ends.
- Refunds must be reviewed and recorded before changing an active subscription.
- Premium QR exports are gated in the owner dashboard; analytics access and retention windows are enforced inside the owner-scoped database function. Effective plan checks use the expiry timestamp immediately, while a pg_cron task normalizes expired plan and add-on records every 15 minutes. Business priority support and assisted setup are fulfilled manually by the operator.

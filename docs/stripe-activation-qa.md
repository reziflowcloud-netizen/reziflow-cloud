# One sandbox subscription, local QA only

This draft serves one synthetic organization and one new test customer. It does not import, update or replay the earlier static Payment Link purchase. The only configured offer is an arbitrary 10 PLN monthly fixture named Starter, independent of commercial prices and VAT.

## Isolated rehearsal

Use the framework readiness workflow. It runs the built app on 127.0.0.1:3119, a disposable PostgreSQL lead_assignment_qa on a random nonstandard loopback port and a test Stripe listener on 127.0.0.1:3121. The workflow never calls Stripe. It creates the order table from tests/stripe-orders-fixture.sql in the disposable DB only. Never apply this table in a working CRM. Vercel refuses this mode.

## Separate real Stripe sandbox trial

1. Use a fresh disposable local CRM with a framework- prefixed artificial organization, active status, Free plan, manual billing provider, no existing period/customer/subscription. Use an unrestricted test admin. Install the same fixture table once. Keep production credentials and data absent. Bind Next only to 127.0.0.1:3119.
2. Select the intended Stripe sandbox and a fresh synthetic Customer with no subscriptions. Confirm the test price is monthly PLN 1000 grosz. Set STRIPE_FIXTURE_MODE=isolated-local, STRIPE_FIXTURE_GATEWAY=stripe-test, STRIPE_FIXTURE_ORG, STRIPE_FIXTURE_CUSTOMER, STRIPE_FIXTURE_PRICE and a new random 16-byte lowercase hex STRIPE_FIXTURE_ORDER. Keep this immutable for the life of the trial. Changing these values causes refusal.
3. Inject STRIPE_FIXTURE_API_KEY (prefer restricted test-only API credentials for Checkout Session creation/read and subscription/invoice reads) and STRIPE_FIXTURE_SECRET (signing secret for this exact test listener) privately at runtime. Never log or send either in chat, Git, screenshots or URLs. Use the same sandbox for API and forwarding. Pin event version 2025-03-31.basil. Forward only checkout.session.completed, checkout.session.async_payment_succeeded and invoice.paid, preserving signed bytes and timestamp, to http://127.0.0.1:3119/api/webhooks/stripe-test. No public CRM routes required.
4. Sign in, open Settings → Billing, click Stripe Checkout TEST once. Check the sandbox and amount before test payment. Verify the signed callback, Starter state, customer and period on the correct synthetic organization. The return URL alone never grants access. Verify duplicate delivery does not extend the period. If response is lost, check the existing Checkout and order before any retry. Opening Checkout is limited to 12 hours from order creation.
5. Stop forwarding and the test process and retire disposable credentials after review. Only synthetic CI was authorized here. Production needs a separate design for multiple orders, expiry, cancellations, refunds, overdue invoices, long-term event recovery and reconciliation.

References: [Stripe webhooks](https://docs.stripe.com/webhooks), [Stripe keys](https://docs.stripe.com/keys).

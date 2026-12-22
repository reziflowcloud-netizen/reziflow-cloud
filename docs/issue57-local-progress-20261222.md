# Issue57 local operator progress - 2026-12-22

Status: IN PROGRESS; do not close this issue as completed. This record contains
only sanitized counts, code revisions and capability states. Private account,
company, user, customer, order, key, grant and filesystem identifiers are excluded.

## Verified baseline

- Actual remote main: e1d5406fa388dfe35dba02bdfa94ad2962baa7b9 (#56).
- Existing Production deployment is READY and matches that revision. No release
  was performed by this local operator cycle. The rollback baseline must retain
  #56 shared-demo isolation; earlier versions without it are not eligible.
- Shared-demo password/data/session safeguards and Dublin placement retained.
- Updated #55 Analytics: 70709eb7ee560b6946947e749bcc11bff0aa5213.
  Exact CI: [Analytics](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51048005037),
  [framework](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51048004978),
  [release](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51048005053): PASS.
- #54 integrated REFERENCE ONLY: 70ccd44ee38632b0151d5e38ca778385f8ddf3bb.
  All five exact-head workflows PASS, including
  [MCP](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51048011635).
  Retains released main and corrected dependency pin. Do not merge this combined
  stack or obsolete dependency PRs.
- #53 Stripe: de3adce37acb7e39aaedbaf3b56346e44bc9d445.
  [Framework](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51051195934)
  and [release](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51051195930): PASS.
- Two isolated new local worktrees; credentials/data not shared between tracks.
  Local operator branches explicitly excluded from automatic Vercel deployments.

## A - Analytics / MCP: BLOCKED, no deployed or connected claim

Owner's explicit staged-release and single-company/personal-admin approval was
found in the private coordination conversation. It need not be requested again.
The shared login is excluded; never choose the first administrator. Independently
verified manifest/release and provider/privacy consent remain separate checks.

PASS: existing protected private-owner profile; current-user DPAPI key custody,
closed ACL, encrypted backup/sign/recovery checks; exact candidate CI; strict TLS
rehearsal evidence reused. An actual provider physical recovery point AFTER
bootstrap is present at 2026-12-22T04:17:03Z. No repeat restore or historical audit.

Actual missing capabilities:

1. Dedicated CRM analytics reader does not exist in the actual project's role
   inventory. No owner/admin connection may substitute for it.
2. Prepared private runtime and publisher remain NOLOGIN. No active protected
   service credentials or server key/manifest installation was verified.
3. Off-machine key/disclosure-pin custody and recovery are NOT VERIFIED. Local
   same-profile DPAPI recovery is not machine-loss recovery.
4. Independent protected manifest input and approved closed-month release/pin
   comparison are not ready. Pilot preflight NOT RUN; do not manufacture expected
   values from the candidate. Live ingress, provider consent/settings and actual
   tool/revocation receipts remain NOT VERIFIED.

Do not bypass these gates by deploying/enabling the provider stack, widening
unrelated grants, changing CRM runtime roles, installing outbox changes or
altering SSL/migrations. After prerequisites: Analytics #55 first; verify release;
extract/reduce MCP against that ACTUAL released main preserving #56/dependency
fixes, rerun exact diff and CI, deploy OFF, then only the approved pilot and both
actual providers. Current ChatGPT and Claude pilot connection states: NOT VERIFIED.

## B - Stripe: prepared, actual Sandbox activation NOT VERIFIED

Independent read-only provider preflight PASS in the intended TEST sandbox:
reserved synthetic Customer balance0, subscriptions across all statuses0,
Checkout sessions0, relevant pending deliveries0. Exactly one active per-unit
licensed price matches PLN1000/month. No customer/price/subscription/session was
created by this local cycle and the legacy Payment Link was not opened or paid.

Fresh owned loopback PostgreSQL, separate from CRM/pilot/private databases. Clean
isolated build PASS, actual traced-artifact exclusion PASS, PostgreSQL route
regressions11/11 PASS, synthetic signed Stripe lifecycle/duplicate race/renewal/
stale-invoice/isolation PASS. These are SIMULATED provider tests, not Sandbox
payment evidence. New Sandbox browser trial has NOT been run, SANDBOX_ACTIVE has
NOT been observed and no external payment has been attempted.

A dedicated CurrentUser-DPAPI credential importer and independently observed
sandbox/customer/price binding are prepared OUTSIDE Git with closed ACL. Existing
legacy full-access test key is NOT reused. Owner-only key creation is prepared in
the correct Sandbox Dashboard with custom permissions: Customers/Events/Invoices/
Prices/Subscriptions READ; Checkout Sessions and CLI Debugging Tools WRITE. Other
permissions remain NONE. The key has not been generated. No API key, webhook
secret or body is logged or published.

Next: owner creates/copies the restricted TEST key into the local hidden importer;
verify profile, same-sandbox listener and read-only provider state again. Capture
listener secret privately in memory. Start exactly ONE
`node tests/stripe-browser-qa.mjs --sandbox` with private runtime injection. Keep
an interruption marker and existing order/database for reconciliation; never
rerun/recharge on ambiguity. Require signed activation plus independent provider
customer/subscription/invoice/period checks, unchanged control organization and
SANDBOX_ACTIVE. Duplicate/stale tests use synthetic fixtures only. Shut down
owned processes/listener and retire the test key after verification. No Live,
Production deployment, price, VAT or commercial billing changes.

## Pending mandatory owner input

- Create the prepared restricted TEST key and save it locally with hidden input;
  never send credentials in chat or GitHub. This is a new security-sensitive
  credential, so final browser creation is left to the owner.
- Identify the approved off-machine recovery custody/destination. Do not upload
  keys to an arbitrary cloud service or treat a same-host copy as off-machine.

No issue closure, merge/deployment, Production migration/role/grant/SSL change,
new paid service, repeated vendor trial, payment replay or historical audit.

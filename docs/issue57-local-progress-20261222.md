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

## B - Stripe: actual Sandbox activation PASS

Exact application revision de3adce37acb7e39aaedbaf3b56346e44bc9d445. Clean local build/artifact exclusion PASS, PostgreSQL11/11 and simulated signed lifecycle/duplicate/stale/renewal controls PASS. Separate owner-created restricted TEST key, fixed private sandbox/customer/price binding, filtered child environment and matching CLI signing secret in memory only. Unrelated balance access correctly denied403.

Exactly ONE invocation of node tests/stripe-browser-qa.mjs --sandbox and ONE Checkout. No legacy Payment Link or earlier purchase replay. Operator's first loopback metadata check refused the CIDR textual presentation BEFORE invoking the browser test; host(inet_server_addr()) now verifies the same exact loopback address without relaxing identity. No external order existed at that point.

The TEST Checkout was opened by the existing browser test; native window binding failed consistently. Owner completed only the existing test payment. Actual SANDBOX_ACTIVE observed2026-12-22T13:06:31.762Z. End-to-end receipt PASS2026-12-22T13:06:33.320Z: Free->Starter through two signed HTTP200 deliveries, paid invoice, exact test Customer/subscription/Price/period, control organization unchanged. Independent connected TEST provider read confirms one active matching monthly PLN10 subscription, paid invoice and remaining amount0. No simulated test is substituted for this result.

[Sanitized actual receipt](evidence/issue57-stripe-sandbox-20261222.json). Order/identity/credential data remain private. Interruption marker prohibits automatic repeat. Local Next, CLI listener and owned loopback PostgreSQL stopped; disposable database retained privately for reconciliation. Restricted TEST key retirement independently verified2026-12-22T13:18:43.2370010Z by a bounded read-only provider request refused with HTTP401. No further payment or subscription operation. No Live activity, Production deployment, new price/VAT or commercial billing changes.

## Authorized continuation and remaining recovery gate

Owner explicitly authorized the bounded MCP identity window. No repeated release
approval is needed. Three independent new service credentials are prepared in a
protected pending profile outside Git; no database identity/grant changes have
executed. Apply remains conditional on verified external recovery and the other
reviewed gates. Unrelated CRM roles, history, outbox, Runner and SSL remain outside
this window.

Owner selected their existing private cloud drive for the encrypted archive.
Destination account was verified in the browser; the available connector belongs
to another account and is not used. New folder is owner-only, general access
restricted; destination details are protected locally and omitted here.

[Portable recovery procedure](mcp-portable-recovery.md): official pinned age1.4.0,
no plaintext key/password file, no secret arguments or raw logs. Synthetic
self-test and seven separate-process integration checks PASS locally, including
source-free restore and overwrite/stale-source refusals. This is operator-tool
evidence, not a real cloud backup or second-host recovery claim. The actual
archive is waiting for the owner's hidden passphrase input; upload, download
comparison, actual archive restore, paper custody and cloud-account recovery
remain pending. Missing approval/manifest/pins will require a later archive
generation; they are not fabricated from the candidate.

No issue closure, merge/deployment, Production migration/role/grant/SSL change,
new paid service, repeated vendor trial, payment replay or historical audit.

## Recovery input clarification

Owner export refused before confirmation; no archive or receipt was created.
The operator prompt previously hid password-validation errors behind a generic
refusal. It now explains the unchanged 32-character minimum and mismatched
confirmation in Russian, allows up to three hidden-input attempts, and never
echoes the passphrase. Synthetic Windows regressions10/10 PASS locally, including
short-input refusal, mismatch refusal and successful corrected input. Actual
external backup and all deployment/connection claims remain pending.

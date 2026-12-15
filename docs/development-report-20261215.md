# Synthetic MCP and security completion — 2026-12-15

Current Production-readiness work supersedes previous pending/hosting/role claims:
[unified readiness and exact release/rollback order](production-readiness-20261215.md).
Earlier sections below retain evidence from their original cycle; no historical
Production audit, accepted vendor trial or Production change was repeated.


Production main remains3bfbb18f0af614d6849667308f046679eb95000e. No merge,
Production deployment, migration, PREFLIGHT/APPLY, role/grant, Vercel environment,
SSL Enforcement or Maintenance Runner change. PR30 remains unreleased. Backlog
including non-UTC push delivery and RESTORED_DATA_MISMATCH is preserved.

## Synthetic HTTPS/MCP — actual vendor acceptance PASS

[Dependent Draft35](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/35)
HEAD 5517b1b435dbd9db8aef20ca568ebd48434cf93a. [Full completion report](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/5517b1b435dbd9db8aef20ca568ebd48434cf93a/docs/mcp-completion-20261215.md) and
[sanitized private-PostgreSQL Journal evidence](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/5517b1b435dbd9db8aef20ca568ebd48434cf93a/docs/evidence/mcp-vendor-15242bee.json) preserve the actual
browser/server correlation, failure fixes, authorization controls and shutdown.
No browser-only Work handoff is needed: both actual vendor tests completed.

| Actual vendor | Organization | analytics_catalog receipt | analytics_summary receipt | November2026 leads |
|---|---|---|---|---:|
| ChatGPT | A |15 at13:17:02.740UTC|16 at13:17:05.290UTC|10|
| Claude | B |18 at13:18:39.286UTC|20 at13:18:43.420UTC|5|

Returned immutable asOf: A2026-12-15T13:03:13.663Z, B2026-12-15T13:11:31.218Z;
these remain the original release times, not tool execution times. No refresh,
privacy-threshold change or new disclosure mechanism was enabled.

Consent Forbidden was caused by no-referrer producing Origin:null on native
form POST, followed by callback CSP/provider account-switch and offline-grant
issues. The fix preserves strict Origin/CSRF checks, exact preregistered callback
URIs, library-generated script hashes without unsafe-inline, explicit background
consent and normal provider session checks. No token, tenant or role bypass.
Native Chromium A→B→A regression now proves the actual HTML/callback flow.

Both artificial owners signed in through the real CRM password handler, not a
pre-signed vendor session. Distinct grants gave A10/B5. B settings listed only B;
automated PostgreSQL tests additionally reject forged tenants/foreign tokens.
After B revocation while its organization stayed enabled, Claude's new tool
attempt required authentication (MCP401 / denied receipt21 at13:21:15.090UTC).
ChatGPT A then still returned10 without reauthorization (receipt22 at13:21:17.747).
After A revocation while A stayed enabled, its fresh requested call failed during
refresh (invalid_grant/reauthentication; OAuth POST400 at13:22:43.266UTC). No
post-revocation allowed tool rows; no denied MCP row is claimed for A's failure
before dispatch. Isolation and revocation PASS from real controls plus negative
PostgreSQL regressions, not natural-language assertions alone.

One free bounded HTTPS session stayed available during diagnosis. Gateway code
reloads preserved the issuer, keys and original six-hour deadline. Separate
artificial loopback CRM/private databases, no Production credentials/data/fallback.
Same-origin login/consent/MCP, secure cookies, canonical issuer, trusted proxy,
strict schemas, current permissions, quotas and safe fixed-field journal retained.
No SDK probe used these live vendor-trial databases. Current official OpenAI,
Anthropic and MCP OAuth requirements were reviewed; preregistered public clients
with PKCE/resource binding worked in both actual products.

All six diagnostic-session grants revoked and both organizations disabled through
real CRM controls. Operator Stop13:27:15.404UTC verified revocation; supervisor
rechecked and killed gateway/tunnel at13:27:20.649UTC. Owned PostgreSQL cluster
port55471 stopped cleanly. All three owned process IDs absent and public health
HTTP530 at13:28:18.702UTC. No live endpoint remains. Private keys/source receipts
are locally protected outside git; sanitized evidence is committed, no erasure of
local source evidence is claimed. Vendor test entries may remain configured with
revoked grants to the stopped disposable issuer.

The temporary allowlisted HTML adapter called real CRM route handlers; it never
started the existing vulnerable Next14.2.35 network server/RSC/image routes. This
is not a complete Next UI smoke or Production dependency clearance. Existing
Next/build dependency remediation remains separate backlog work.

## Analytics refresh and small organizations

[Draft34](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/34) remains
999fb4ed78d738ce9bd9ffcaef18f802395a3f19; latest exact-head CI is recorded below. No automatic refresh was activated or privacy threshold lowered.
[Concrete review-only publisher proposal](analytics-refresh-proposal-20261215.md)
defines monthly immutable epochs, explicit asOf, private append-only disclosure
history including legacy bundles, joint trajectory/complement admission over ALL
prior releases and whole-family refusal. Small populations often remain stale;
cadence, k(delta), pairwise comparisons or naive noise are not claimed safe.
Independent privacy review is mandatory before implementation/activation.

## Atomic deletion and roles

Independent [Draft36](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/36),
base released main, HEAD cfec0eb2c1b639d289e9964e35c69fc459936bff. Actual PostgreSQL
atomic deletion CI49510828953 and release gates49510828941 tracked on the PR.
Local9/9 includes actual restricted LOGIN,42501 refusal and a real concurrent
Case tenant-change/cascade isolation regression. Previous7/7 exact-head CI logs
were inspected before the extra concurrency guards. The first new Linux
concurrency probe needed pg_stat_clear_snapshot to observe live activity inside
its polling transaction; that test observer was corrected without changing the
row lock, grants or application behavior. Latest exact-head status is on the PR.
Client, Case and Organization DB effects are transactional; external file cleanup
starts only after commit with encrypted durable outbox, lease/retry/manual-review
handling. DB refusal preserves all children/files. Tenant/admin/archive rules and
existing history policy are unchanged; grants are not widened.
[Implementation and release gates](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/codex/atomic-deletion-20261215/docs/atomic-deletion-20261215.md).

One additive Draft-only outbox migration and a new stable encryption key are
required for future file-bearing deletion. No Production migration/key was added.
The old restricted profile intentionally denies outbox and explicit history
DELETE. Safe refusal is proved; successful Client/Organization operation under
that profile is NOT claimed. Existing Case cascades can succeed. Outbox ACL/RLS,
worker operation, and history policy conflicts remain review gates. No grants
were expanded to pass tests.

[Runner compatibility proposal](maintenance-role-compatibility-proposal-20261215.md)
separates migration ownership from runtime capabilities with versioned protected
identities and sealed-plan fingerprints; every existing guard stays mandatory.
It is a separate proposed change, not a bypass or modification to the Runner.
The fixed candidate rights matrix remains in runtime-grant-matrix.md and the
52-table fixture. Role cutover is not ready until these gates are resolved.

## SSL and historical audit

[SSL order, parameters, health and recovery plan](ssl-cutover-readiness-20261215.md):
actual Prisma synthetic TLS controls PASS; approved Direct5432 and Pooler6543
pre-auth TLS1.3 hostname/CA handshakes PASS without credentials or database SQL.
Dashboard read confirms Enforcement OFF, pool15/max200. Production DATABASE_URL
is Sensitive/unreadable in Vercel; its deployed strict options/mode/CA packaging,
pooler backend leg and complete client inventory remain unproved. NO-GO for
Enforcement; no setting/deployment was changed. Nonsecret owner attestation and
approved staging evidence are the remaining concrete gates.

Historical audit is CLOSED/PASS for the previously checked dangling/cross-tenant
links:1379 Leads,330 Clients,329 Cases; all tested dangling/foreign links0.
No new Production audit or data query was executed. The two valid same-tenant
assignment differences are recorded without automatic repair. Earlier aggregate
evidence remains in security-preparation-20261214.md.

## Exact-head evidence

- Analytics34:999fb4ed78d738ce9bd9ffcaef18f802395a3f19; Analytics CI49509591940
  PASS8/8. Release gates49509592486 PASS.
- MCP35:5517b1b435dbd9db8aef20ca568ebd48434cf93a; code f6b39880142b001edb166f61eb0b0e7e88477836
  CI49549569550 PASS: Analytics8/MCP8/password1/lifecycle1 (18/18), native browser
  consent/callback/account switching, TypeScript and disabled build; raw logs
  checked. Final documentation-head CI is recorded on Draft35.
- Atomic36:cfec0eb2c1b639d289e9964e35c69fc459936bff; green runs above.
- Security33: documentation commit/CI recorded on the PR; no application change.

Requested synthetic acceptance has no remaining blocker: both actual vendors,
both tools, correct A10/B5, isolation, revocation and application CI PASS; final
documentation-head CI is recorded on the PRs. Production Next remediation,
private-store hosting/key/ACL/retention review, official directory submission,
formal Analytics refresh privacy review, outbox/key/worker/history decisions,
Runner compatibility and deployed TLS/client inventory remain release gates.
No Production action is authorized by these results.

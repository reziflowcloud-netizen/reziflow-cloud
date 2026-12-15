# Synthetic MCP and security completion — 2026-12-15

Production main remains3bfbb18f0af614d6849667308f046679eb95000e. No merge,
Production deployment, migration, PREFLIGHT/APPLY, role/grant, Vercel environment,
SSL Enforcement or Maintenance Runner change. PR30 remains unreleased. Backlog
including non-UTC push delivery and RESTORED_DATA_MISMATCH is preserved.

## Synthetic HTTPS/MCP

[Draft35](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/35) remains
dependent on Analytics34. Focused security review and a single free,90-minute
synthetic HTTPS endpoint were completed. Exact implementation/evidence and
vendor instructions are in
[synthetic HTTPS review](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/codex/mcp-20261214/docs/synthetic-https-review-20261215.md).

MCP URL: https://veterans-higher-resolution-transition.trycloudflare.com/mcp .
Hard expiry2026-12-15 10:50:09UTC /11:50:09Warsaw. Fresh artificial CRM and separate
private databases, fresh secrets, no Production fallback or inherited credentials.
Same-origin real password handlers, login, consent, OAuth and MCP; strict proxy,
canonical issuer, secure cookies, allowlisted routes, rate limits and no sensitive
request logging. Integration starts OFF; immediate disable/revoke and supervisor
network shutdown at expiry are provided. No new paid service or Production store.

Public browser/protocol probe PASS for A/B: bad password401, real form login,
secure host-only cookie, enable, consent+PKCE, MCP summary10/5 leads, revoke,
token refusal and disable. This probe stopped before vendor callbacks; it is
explicitly NOT a real ChatGPT/Claude success. Actual logged-in vendor accounts
were tested separately: both performed real discovery with own preregistered
clients. ChatGPT reached its final Connect/privacy dialog; Claude accepted the
connector and redirected to synthetic CRM login. Final user consent/vendor tool
calls remain unverified, with concrete prepared UI and instructions provided.

Next14.2.35 network-server advisories were found during review. The test endpoint
does not start that server or expose RSC/image endpoints; a minimal HTML shell
calls actual CRM login/settings route handlers. This is not a full Next UI smoke.
source-map-js was updated to1.3.0. Production Next remediation is outstanding.
Latest npm audit still reports4 affected modules: Next critical, Browserslist
high, baseline-browser-mapping and postcss-selector-parser moderate. No clean
dependency audit is claimed. The latter three handle build/browser-query/CSS
inputs, which the allowlisted pilot does not accept or run from public requests;
their repository upgrades remain separate remediation work.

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
- MCP35:bdffbe7284b47191f680fd7460821b5dc8892002; CI49509599437 PASS, raw logs
  confirm Analytics8/MCP7/password1, TypeScript and disabled build. Initial
  run49509064066 exposed a test crossing a minute boundary, now fixed in34 and
  incorporated into35; no runtime quota or privacy weakening.
- Atomic36:cfec0eb2c1b639d289e9964e35c69fc459936bff; green runs above.
- Security33: documentation commit/CI recorded on the PR; no application change.

Real blockers: final account consent/vendor tool results; temporary deadline;
Production Next upgrade; formal refresh privacy review; outbox/key/worker and
history permission decisions; Runner compatibility implementation/review; deployed
TLS/client inventory and staging proof. None authorizes a Production action.

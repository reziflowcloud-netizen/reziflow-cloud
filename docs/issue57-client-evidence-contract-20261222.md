# Issue57 client evidence contract before SSL switching

Preparation only. This contract installs no configuration, opens no endpoint and
authorizes no Production operation. H1 is complete and must not be repeated to
fill a different evidence gap. Stripe is excluded. Read together with
[the separate TLS windows](issue57-tls-gate-20261222.md) and
[the executed H1 receipt](evidence/issue57-h1-hosted-tls-20261222.json).

## Record provenance before assigning a readiness result

Every assertion needs its subject, source revision, observation time, method,
scope and limitations. A local profile, source graph, provider metadata and an
executed application process are different subjects. A record about one never
silently becomes a record about another.

| Provenance | Meaning | Example in the present record |
| --- | --- | --- |
| Observed | Directly verified by the stated method for the stated subject | H1 actual private-runtime connection and subsequent endpoint404; PR59 source/build traces |
| Declared | A responsible operator states intent or use; independent technical evidence is absent or partial | A tool is said to be unused; a desired environment option is listed in a plan |
| Unavailable | The necessary subject/value cannot be inspected through current access | Deployed Vercel Sensitive URL options; an unknown tool's actual target |
| Proposed | A reviewed candidate operation or configuration, not installed or observed live | Offline Prisma option diff; uninstalled Runner profile |

A PASS belongs only to its observed subject. A self-declared boolean, a copied
PASS string or an arbitrary evidence URL is not attestation. These records are
for review; no JSON/worksheet can authorize a cutover. Private identity and
credential bindings remain in the protected operator record, never in this file.

For each used client record only these nonsecret fields publicly: workload,
driver/version, transport mode/port, TLS option names and safe enum values,
CA fingerprint, observed absolute CA path, exact source revision, evidence type,
timestamp, result and next required window. URLs containing credentials, host or
account bindings, customer data, raw SQL/session lists and arbitrary request/log
bodies stay excluded. Use a private evidence reference for operational owners.

## Reconciled current assertions

| Subject | Observed | Proposed, declared or unavailable | Consequence |
| --- | --- | --- | --- |
| PR59 c01f536bd8e1de0ddb9a6bfd6af18dadc5aebb62 |119 handlers,116 transitive shared-Prisma paths and matching CA traces; five Linux/regression jobs PASS | Actual active deployments and their environment values unavailable from these tests | Keep this as source/build coverage; do not mark deployed trust PASS |
| H1 Draft60 0a42d49ebe94f51744a40bd2787e5fc86f957dac | Standalone Prisma5.22, strict CA/hostname, private role/binding, backend TLS and cold/warm/reconnect3/3; teardown PASS | Next CRM function layout and current CRM environment not observed by H1 | Reuse H1 only for that artifact/private route |
| Local protected CRM profiles | Existing bounded own-connection evidence: strict client CA/hostname; both standard Pooler modes backend TLS false | Offline option changes proposed; equality with deployed Sensitive values unavailable | Keep local and deployed subjects separate; no alternate endpoint or fallback |
| Installed Runner | Corrected source7e6ba826/profile/launcher installed; actual libpq18.6/Prisma5.22 own-metadata checks PASS4/4 on approved Direct/Transaction paths | Full live PREFLIGHT/APPLY not performed or implied; no Production configuration changed | Installation and bounded metadata gate complete; preserve old recovery pair |
| Other projects/tools | Existing narrow local inventory found no matching scheduled tasks or ambient DB-variable names; one visible Vercel project | Coordinator7970323681 records no personal external integrations or direct tools; this does not attest operator-managed activity or identify two unclassified connections | Reconciled active/retired/unresolved classifications in residual closure; do not ask owner the same questions |

PR59 CI references: [framework and inventory](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51103164690),
[regressions](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51103164653).
The operator candidate's actual PostgreSQL/Runner evidence is recorded in
[Runner readiness](issue57-runner-client-readiness-20261222.md). H1 did not
install or verify the currently installed Runner.

## Close each workload, without inferring absence

1. CRM login/API/bulk/notifications share the reviewed Prisma module in source.
   Preserve PR59's explicit dynamic path and mandatory-route checks. For the
   selected future client release, record the exact Next/Prisma/CA artifact and
   verify actual options/CA resolution in that deployed CRM process through an
   approved protected method. A standalone diagnostic process is insufficient.
   Any instrumentation or separate staging environment needs its own reviewed
   scope; do not mount a public DB diagnostic endpoint in Production.
2. Notifications initiated by HTTPS scripts do not create an additional database
   client. Retain the actual app-client dependency and verify representative
   scheduler/bulk behavior using isolated fixtures. Do not replay provider jobs
   or change subscriptions/schedules to prove TLS readiness.
3. Runner/libpq and Runner/Prisma are distinct clients. Preserve the approved
   Direct host, role and CA. Source-correct libpq verify-full does not establish
   correct Prisma sslcert or an installed-package PASS. No Production PREFLIGHT,
   APPLY or migration is implied by installing/verifying a package.
4. Legacy DB scripts, manual consoles, exports/imports and scheduled backups need
   an operator classification: used with the approved strict target; explicitly
   retired/disabled with a responsible operator's record; or unknown. Do not run
   a legacy check-db/backfill/seed to find its target. Read configuration only in
   the protected workspace, if authorized, and return classification rather than
   its values. A declared retirement and its corroborating check remain distinct.
5. Other projects may share a database despite different names. If their actual
   settings are unavailable, leave them unknown. If authorized settings become
   available, compare the nonsecret target identity locally against the protected
   CRM binding and report only same-target/different-target/unresolved. A Vercel
   project list or a momentary connection count cannot close this item.
6. Future MCP reader/private runtime/publisher remain separate clients. Their
   source and rights must not be added to PR59 by a broad driver allowlist. Keep
   reader NOLOGIN and MCP OFF; absent future clients are not active CRM consumers.

An observation period must cover the actual scheduled workloads; a short idle
snapshot cannot establish absence of a daily, weekly or manually triggered job.
Do not terminate sessions or disable another project under inventory authority.

## Missing access and windows, in dependency order

Before a client configuration release, privately reconcile the authoritative
current configuration or an explicitly approved replacement profile, target and
credential identity. Vercel Sensitive metadata does not reveal the value. Do not
claim an exact before/after diff against Production by comparing only a local
profile. The existing offline planner proves preservation within its supplied
input, not that input's equality with the running deployment.

The completed Runner window selected the pinned corrected source/profile and
retained the old package/profile; old plans must not be replayed. It did not
switch roles, SSL, transport endpoints or migrations. The separate client window
then installs only the approved strict options/CA and verifies actual CRM
cold/warm/pool-reconnect behavior, login/scoped routes and synthetic workloads.
Preserve #56 demo isolation, previous configuration and named recovery authority.
No automatic downgrade, alternative host, password reset or weaker certificate
validation is a recovery action.

Backend TLS false on the existing CRM Pooler is still an explicit open gate. It
does not authorize an early Enforcement toggle. Complete client trust/inventory
and the approved client window first; verify the backend leg true only in the
separately approved Enforcement window. A pre-Enforcement review must neither
claim backend PASS now nor require changing SSL merely to collect its baseline.
After the authorized toggle, reconnect each used mode, verify both legs and
observe the documented5/15/30-minute health checks. Failure freezes the rollout
for the named recovery decision; no grant widening or automatic rollback.

Current result remains NO-GO: deployed CRM attestation and operator-client closure
are unavailable/incomplete. Installed Runner and bounded metadata verification
are complete per their separate receipts. This reconciliation adds no new live
query and does not expand any prior authorization.

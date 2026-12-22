# Production readiness — 2026-12-15

December21 current status and permissions: [Production release preparation](production-release-20261221.md). The following December15 snapshot is historical; Supabase is now Pro and the published Next patch is applied in the new candidates.

Preparation only. Production remains main `3bfbb18f0af614d6849667308f046679eb95000e`.
No PR merged, Production deployment/environment/migration/PREFLIGHT/APPLY,
SSL Enforcement, role/grant, installed Maintenance Runner or paid service changed.
PR30 and other backlog remain outside this release. Historical audit remains
CLOSED/PASS:1379 Leads,330 Clients,329 Cases; checked foreign/dangling links0.
Two same-tenant assignment differences remain untouched. No historical repeat.
Accepted actual ChatGPT/Claude synthetic trial is preserved and was not repeated.

## Component decision

| Component | Prepared result | Remaining Production gate |
|---|---|---|
| Permanent HTTPS/MCP | Existing Vercel project/domain, `/api/legalhub/mcp`; same-origin login/consent, canonical issuer, owner controls, default OFF, manifest/pilot/release pins | Separate private DB, persistent keys, operator bootstrap/backup, approved staging ingress/log/TLS/pool evidence |
| Analytics | Immutable v2, k=5, joint suppression/complements, bounds and CRM read-only retained; missing/tampered release refuses without republication | Initial owner-approved pinned publication; regular refresh remains review-only |
| Refresh privacy | Bounded offline reconstruction checks and concrete closed-month flow proposal | Record/person privacy unit, historical-disclosure/cohort/linkage proof and independent publication review; no automatic stock refresh |
| Framework | Next16.5.1/React19.3.1, async APIs, actual CRM browser regression, all-dependency audit0; private artifact tracing fixed | Announced Dec15 security patch/advisories must be published, assessed and applied before GO; audit0 is not proof against unpublished issues |
| Atomic deletion | Client/Case/Organization plus single-document/comment-attachment DB transactions; encrypted durable cleanup queue and separate worker | Approved additive migration, key, exact INSERT-only/RLS profile and running cleanup worker before file-delete release |
| PostgreSQL roles | Fixed53-table envelope:49 CRUD,3 SI history,1 reserved outbox; separately reviewed enqueue-only web/cleanup worker, CRM column reader/private/publisher | Provisioned identities, effective default/PUBLIC/managed ACL review and staging cutover proof; no blanket grants |
| Maintenance Runner | Exact-hash outbox SQL contract, exact3-policy restore closure, effective capability drift and role OID sealed; actual restricted LOGIN and dump/restore tests | Review/install this pinned package and explicit protected profile in a separate authorized operation; future new-sequence split-role migrations still STOP |
| SSL | Actual Direct and Pooler strict Prisma cold/warm own-connection metadata PASS with explicit approved Supabase CA; CA packaged and pinned | Pooler backend TLS is currently false while Enforcement OFF; approved staging Enforcement-on/recycle and deployed-client attestation still required; no toggle here |

## Existing infrastructure, store and costs

Prepared endpoint: `https://legalhubcrm.com/api/legalhub/mcp`.
Issuer: `https://legalhubcrm.com/api/legalhub`; login `/login`; owner controls
`/settings/ai-connections`. These are planned URLs, not an activated MCP service.
The existing Vercel project is `prj_gMUViebCat7Kp7c9WuvMZiiCNQFe`, Node24.
Other CRM aliases point users to the canonical origin for management; cookies
remain Secure/HttpOnly/host-only. No tunnel is needed for permanent hosting.

Keep a physically separate private PostgreSQL database for releases, OAuth
artifacts, grants, consent, quota and safe audit. Reuse an existing eligible
private database if its availability, isolation, backup and billing are proved;
none is currently verified. Otherwise propose another private Supabase project
on the existing provider. Do not substitute schemas in the CRM database or the
unrelated project returned by the connected account's inventory.

Actual Dashboard verification: CRM project eojgsvgopngkmhhfdcbd belongs to
organization btgxrccchaawdnkvzbpo, named reziflowcloud-netizen's, currently **Free**,
one Nano/eu-west-1. Protected CRM hostname binding matches. Kitchen CRM is a
different organization/project and is not used. Vercel Pro is confirmed by owner.
[Exact upgrade page](https://supabase.com/dashboard/org/btgxrccchaawdnkvzbpo/billing?panel=subscriptionPlan&source=org_plan_badge).

Concrete same-org plan: legalhub-mcp-private, Micro/1GB/eu-west-1; no paid add-ons,
no new Vercel project, no CRM compute resize. Approximately **$35/month total
Supabase** before tax/overages: Pro25 + existing Nano10 + new Micro10 - compute
credit10. Both computes are hourly0.01344; actual invoice varies by hours/proration.
Nano is not resized automatically; on a paid plan it costs like Micro. A later
resize has downtime and needs a separate window. Compute is outside spend cap.
Nothing purchased/created. See [verified account and plan](supabase-legalhub-verification-20261215.md)
and [non-executable provisioning specification](mcp-private-project-plan-20261215.json).
Existing Vercel usage is billed on its already confirmed Pro plan; no additional
fixed plan/project charge is proposed. CRM model API cost remains0.

Review-only SQL separates reader, private runtime, publisher and cleanup worker.
OAuth artifact AEAD binds model and hashed key; persistent signing/cookie/AEAD
keys belong in server-only Sensitive configuration and protected recovery material.
No provider API keys. Runtime rejects privileged roles, excess CRM columns,
sequence access, private release INSERT/mutation, unsafe TLS, preview hosting,
foreign targets, same-database cluster/OID identity despite alternate Pooler routes, mismatched pins and verbose debug configuration. Private runtime
cannot un-revoke or rewrite connection identity; expired connections stop consuming
the active budget. Consent/control and tool audits exclude bodies/tokens/secrets.
Platform request logs/redaction and backup/key recovery still need approved
staging proof. [Detailed hosting plan](mcp-production-readiness-20261215.md).

## Additional actual SSL and catalog evidence

At2026-12-15T16:38UTC the same approved Pooler hostname/credentials passed actual
Prisma5.22 Rust cold/warm read-only own-connection metadata using explicit approved
Supabase CA. Native/default trust had returned P1001; the verified peer chain
anchors at the existing Supabase root, not native-root-only trust. Node strict
pre-auth TLS1.3 and libpq verify-full also pass. No endpoint/credential/server TLS
changes, CRM table reads or persistent writes. Sanitized [client receipt](evidence/ssl-pooler-client-20261215.json).
Pooler backend pg_stat_ssl=false with Enforcement OFF is an observed separate
leg; it does not negate client TLS. It still needs an authorized synthetic
Enforcement-on/recycle test before any real CRM toggle. The exact deployed
Sensitive URL/trust and full client inventory remain gating, not inferred here.

A separate read-only pg_catalog inventory (not the closed historical audit) found
PUBLIC table-DML-without-RLS0, anon/authenticated table-wide CRUD0, PUBLIC schema
CREATE false and PUBLIC default-ACL entries0. service_role remains privileged as
expected, not an eligible CRM/reader/worker identity. This is table-wide/catalog
proof, not a claim that every column/function/default-client profile is certified.
No Production grants changed. Outbox guard now checks all public relations/column
rights, sequence access, schema/database creation and public definer execution;
negative actual-GRANT fixtures refuse. Runner also seals role OID; recreating a
principal under the same name/flags/grants invalidates old plans.14 closed-profile
checks and11 atomic-deletion tests PASS locally.

## Privacy and small organizations

Immutable v2 is a dated disclosure, not a live operational dashboard. A month
cohort's present state is never represented as a historical organization snapshot.
Production serving uses prepublished per-organization hashes; no first-call
publication, forced refresh, version reset, key reset or missing-ledger fallback.
Restore requires OFF/revocation/key rotation and pin verification before new consent.

Preferred first recurring proposal: once-only `leads_created` for disjoint CLOSED
creation months, scheduled day2 at09:00 Europe/Warsaw, immutable after publication.
Do not periodically republish mutable active-case/overdue-task inventories or
overlapping rolling totals. Earlier v2 disclosures, cross-metric atoms, changed/
deleted records, immutable cohort assignment and person/linkage must be accounted
for. The present aggregate-only v2 ledger cannot reconstruct missing prior record
membership after the CRM changes. Refuse publication when evidence is incomplete.
No new publisher, scheduler or privacy mechanism is activated.

Offline tests reject net differences below5, deleted/moved identities, fabricated
prefix history and a three-way atom of1 even when pairwise margins are at least5.
They are review tools, not an anonymity theorem or an enabled refresh mechanism.
Four records remain suppressed. Five in a uniform atom can be useful; ten split
4+6 can suppress the whole family; even20 records spread across many joint atoms
can reveal little. Record k=5 does not mean5 distinct people or differential privacy.
For small organizations pilot usefulness should be measured by visible metrics and
age of `asOf`, not solved by lowering k or exposing complementary totals.
[Detailed privacy review](analytics-privacy-readiness-20261215.md).

## Integrated review and verification

Draft33 contains a local integration of37,36,34 and35 so CI exercises the union;
this is not a GitHub/main merge. Preserve separate feature releases and release33
last as the remaining operator/docs diff. Feature exact heads/check links live in
their PR descriptions and the final handoff; do not approve a stale head.

Review corrected: nontransactional individual-file deletion, direct redundant
history DELETE, excessive outbox coupling to the web role, managed default grants,
role-dependent policy restore, same-name role replacement, worker column/sequence/DDL privilege drift, OAuth artifact substitution, mutable grant binding,
expired connection-budget exhaustion, artifact private-file tracing, missing-ledger
republication and unsafe repeated refresh assumptions. No history policy weakened.
Parent cascades retain their existing behavior: SI history is protected from direct
runtime UPDATE/DELETE while the parent exists; deleting the parent still removes
its dependent history. This does not claim indefinite/tamper-proof retention.

Actual isolated PostgreSQL deletion11/11; restricted CRM/notifications/raw SQL/
sequence/bulk matrix3/3 plus its7 restricted-role route/bulk subtests; structure restore/mutation129
checks; closed outbox policy/role/dump-restore14 checks PASS locally. Hosted built
Next SDK regression covers real CRM password login, owner consent, both tools A10/
B5, restart, exact SQL profiles, pins, isolation and revocation. This is new-adapter
regression, not another vendor trial. All-dependency audit0, TypeScript, build and
artifact exclusion pass. CI additionally runs Linux17.12 and Windows17.11/17.12/
18.6/18.7 and cross-version restores. Final exact-head conclusions must be green
before release; a green synthetic suite does not establish Production Pooler trust.

## Observed legacy RLS and final role contract

Catalog-only verification found32 existing RLS-enabled tables with zero policies;
31 are CRM and one is _prisma_migrations. A plain GRANT-only role switch would
silently hide rows/reject writes, including the seven-column-set Analytics reader.
The isolated role suite now proves that refusal before policies, then tests the
same endpoints/bulk/history/cascades with31 exact-runtime policies and unchanged
grants. Hosted SDK QA reproduces the same baseline with7 exact-reader SELECT
policies. These are shared application/reader identities as already reviewed:
API authorization/scoped queries enforce tenant isolation; this is not per-tenant
DB RLS and does not add PUBLIC table privileges or BYPASSRLS.

The review-only scripts/security/crm-role-rls-bundle.sql creates the38 CRM policies
transactionally; outbox3 policies remain in their reviewed owner profile. Nothing
is applied to Production. Installed Runner stays unchanged. Draft Runner requires
explicit protected crmPolicyProfile v1/runtimeRole/readerRole and matching
cleanupPolicyProfile; exact41 definitions/flags are restored/fingerprinted.
Unknown, missing, broader and source-role-OID policies still refuse. Migration
metadata has neither application policy nor grant.11 additional actual restore/
mutation checks PASS locally;14 outbox/role-identity checks remain PASS.

## Exact future release order — all Production steps require later authorization

1. Before provisioning, obtain explicit organization Pro/new Micro cost approval
   against the verified plan; do not resize the existing CRM Nano or create paid
   add-ons. Provisioning is not authorized by this preparation. Close technical gates: published Next security patch/advisories, full integrated
   exact-head CI, approved store/key/backup design, operator package review and
   approved staging TLS/Pooler/log/concurrency evidence. Record main/deployment and
   pending migration set anew; don't use today's hashes as perpetual authorization.
2. Separately install reviewed Runner package from pinned Draft33 source with its
   existing protected transport/owner identity; no automatic installed-code update.
   Raw SQL hashes, Git cleanliness, commit, drift, lock, structure, restore, sealed
   plan/time/consumption, TLS and identity checks remain. No guard bypass.
3. Release37 security baseline first, including its eventual published security
   patch, with MCP OFF. Health-check actual login/navigation, profile refresh,
   scoped CRM lists/details, bulk, notifications and scheduler in a designated
   synthetic tenant. Record this patched deployment as rollback baseline.
4. In a separate client-config release/window, package trusted CA and strict Prisma
   parameters for every existing path. Prove cold/warm transactions/recycle and
   Pooler backend TLS BEFORE separately authorized Enforcement. Observe5/15/30min;
   don't combine the Enforcement and role cutover windows.
5. Release36 only after exact additive outbox migration is authorized and exercised
   by the reviewed Runner. Keep migration bytes exact (`-text` attribute); do not
   relax dollar-body/EOL guards. Prepare encrypted key and separately privileged
   worker before web file-delete operations use the queue; prove retry/drain and
   manual-review handling. Retain the queue on rollback; never remove files first.
6. In a separate role window provision/review actual effective privileges, create
   the reviewed38 CRM and3 outbox policies, update the protected Runner applicationRole/profile and
   web runtime connection coherently, and invalidate old plans. `cleanupPolicyProfile`
   is version1 with exact runtimeRole/workerRole; applicationRole must match. Also pin crmPolicyProfile version1/runtimeRole/readerRole; do not switch on GRANTs alone.
   Confirm existing history SI, parent cascades, raw/sequence/bulk/notifications,
   worker isolation and no admin memberships. Owner DDL identity stays separate.
   New-sequence migrations with different owner/runtime roles remain refused.
7. Release34, bootstrap the approved separate private store with operator/publisher
   identity, obtain named owner's sharing consent and publish/pin its initial
   immutable release under reviewed policy. No recurring refresh activation.
8. After34 is merged, retarget35 from its dependent34 branch to main and recheck
   the reduced diff and CI. Release35 with global and organization integration OFF, preregister the exact
   ChatGPT/Claude clients/callbacks, persistent keys and approved manifest. Prove
   hosted discovery/401 challenge, same-origin cookies/PKCE, target role binding,
   log redaction, restart, restore and revocation in approved synthetic staging.
9. With the named pilot owner's explicit consent to provider/account/data/retention,
   allow only that organization, let its owner acknowledge sharing in CRM settings,
   then perform first real-data connection under the agreed monitoring window.
   Verify only approved aggregates/asOf; no customer-level payload. Revoke/disable
   on any failed gate. Official directory publication remains a later project.
10. Release the remaining Draft33 operator/docs diff after dependencies, rechecking
    its final reduced diff/CI. Do not reapply migrations or replace feature releases
    with an unreviewed integration-branch deployment. PR30/backlog stay untouched.

## Rollback and recovery

Current historical READY deployment is `dpl_2z3FRyin6yW54padMoiDgmMhnxAN` at main3bf;
previous is `dpl_DCSJhJSQpfJkRYn7eqhy2SjsZrbT`. After37 record a PATCHED rollback
deployment; do not default to reintroducing known Next vulnerabilities.
First containment for MCP is global/organization OFF plus revocation, with safe
audit preserved. Roll back application code/config only through an authorized
operator and compatible patched build. Retain additive outbox schema/jobs, AEAD
keys, immutable disclosures and pins; no automatic down migration or reconstruction.
Keep a compatible worker draining committed jobs. Private-store restore requires
OFF, all grants revoked, artifact/cookie/signing key rotation and disclosure-pin
verification before fresh consent. Never resurrect grants from a stale backup.
Role rollback uses a reviewed prior identity/profile/config as a separate approved
operation; no automatic blanket grants, ownership or BYPASSRLS. For SSL failure
freeze rollout, classify the leg, restore only an approved prior client release;
any Enforcement reversal needs explicit operator decision, never weaker trust.

## Consolidated owner decisions (after technical gates, no approval requested now)

1. Approve upgrading verified organization btgxrccchaawdnkvzbpo to Pro and creating
   its separate legalhub-mcp-private Micro: about $35/month total Supabase before
   tax/overages at current rates, subject to the live checkout. No existing CRM
   compute resize or new Vercel project. Approve key custodian, backup/restore,
   consent/audit retention and narrow operator/publisher/worker identities.
2. Approve pilot privacy scope: initial immutable dated v2, or a separately reviewed
   closed-month flow contract with privacy unit, prior-disclosure and immutable
   cohort proof. General mutable inventory refresh is not ready for activation.
3. Approve pinned release heads and separate windows/actions for Runner installation,
   outbox migration/worker, client configuration, roles and SSL Enforcement AFTER
   their technical gates pass. Current permission does not authorize these actions.
4. Name the first pilot organization and its consenting owner/provider accounts;
   record explicit aggregate sharing/retention consent before any real-data transfer.

No need to send secrets or authorize routine development fixes. Variant A only;
no embedded AI chat/analyst UI, API-key settings or CRM model calls.

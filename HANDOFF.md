## 8099204882 · PR #104 hosted organizations

The separate /organizations issuer supports signed admission and independent ChatGPT and Claude permissions. Follow [hosted admission and consent](tenant-sandbox/README.md#hosted-admission-and-consent) in the companion CRM release. The TestRezidents issuer, client identities and consent text stay unchanged. Local CI uses synthetic clients and does not establish a live provider connection. Earlier loopback-only notes below describe the previous candidate.

## 8098264086 · independent current data consent

The [separate opt-in application](tenant-sandbox/README.md) uses CRM settings for provider-level reports or current access. Tested only on disposable PostgreSQL. No pilot release or permission change.

# LegalHub CRM Handoff

## Current production baseline — 2026-12-25, issue #57

[Accepted pilot](https://github.com/reziflowcloud-netizen/reziflow-cloud/issues/57#issuecomment-8060532415).
ChatGPT and Claude are connected for **TestRezidents only**, using one
approved synthetic snapshot. November 2026 leads_created is explicitly zero.
No live customer feeds or scheduled refresh. Prior OFF entries below record
earlier stages. They do not describe the deployed pilot. New installations
remain disabled by default. SSL enforcement is on for both databases.

Git main 672f3cb includes #48 and #62. Production CRM also carries the
separately packaged GET/POST /bridge adapter (dpl_9TgySjhqnKZqV7q5SJZQBPcwiJGy).
Keep the CRM domain, login, demo restrictions, session signing, bridge config,
notification scheduler and TLS settings. Preserve the separate identity
(dpl_baJgzw1HSe6uDWvPSj9XF7nFRXxW) and MCP (dpl_FxLwsJYu1JhYrShG6yPDdsPbZX5B)
deployments. MCP source is #91 a48e7442467e1b8d5b107d30d0845d8faa88bf3c.
Do not promote a plain main build or merge into an auto-deploying main until
the bridge is included and verified. Do not copy deployment secrets into Git.
Rollback CRM to its recorded artifact, keeping the other services in place.

## Issue #57 / 8061471434 — separate current CRM candidate

See [current/README.md](current/README.md). Local synthetic only. Neither current grants nor the deployed pilot are upgraded. Keep #95 separate from PATCH and Stripe.

## Earlier milestones (historical)

## Issue57 /8046727109 - TestRezidents native OAuth, OFF

See serving/review/release.md. One approval per deployment, no periodic signers
or CRM installer. Native CRM session, private one-use approval, both tools.
Release requires owner authorization and independently verified role isolation.
No live access, activation, real provider trial or new storage delivery.

## Issue57 /8046251311 - paired receipt rotation #91, OFF

See serving/review/rotation.md, routes.md and native.md. Separate packages
and clocked receipt delivery exercised in isolated CI. External signers and
live custody evidence unavailable. Native CRM authority is a prototype pending
owner decision. Keep #88 OFF. No live operations or storage delivery.

## Issue57 /8045541344 - TestRezidents candidate #91, OFF

See serving/README.md for installation gates and rollback. Synthetic CI only.
Two cooperating private transactions across revisions, no physical cap guarantee.
Private-only residual management risk accepted conditionally. CRM installer still
requires independent provisioning. No deployment, live authorization or DB changes.

## Issue57 /8044915754 - isolated managed review #90, OFF

See serving/review/README.md. No live trust anchor, role changes or deployment.
The default worker continues to reject all membership edges. A hard shared cap is unproven.

## Issue57 /8044691891 - bridge review #89, OFF

Dependent on #87. Disposable-only install and quarantine rollback. See serving/README.md.
No live database work. Private ADMIN and mandatory shared capacity remain open per 8043831662.

## Issue57 /8043356535 - durable split candidate #87, OFF

Dependent on #86. See serving/README.md for artifact boundaries, state privileges and the shared private capacity prerequisite. Synthetic PostgreSQL and HTTPS only. No live route or operational change. Next action is operator verification of an isolated managed route and runtime identities.

## Issue57 /8041852969 - split loopback candidate #86, default OFF

Based on #85. Run tests/split/run.sh in the disposable Linux CI environment. CRM owns session and access decisions over authenticated HTTPS. Two isolated Next workers read sealed releases with one private session each. No live rollout. Durable cross-revision consent/replay handling, managed role checks, key custody and fleet-wide capacity remain prerequisites.

## Issue57 /8038509428 - Next HTTP synthetic CRM metrics, default OFF

Dependent on #84. Shared eligibility plus actual Next login/settings/OAuth and tenant-pinned Analytics release tests. The two-process local gate has synthetic-only limits. No live Vercel admission, independent custody, managed role approval or provider connection inferred. See PR CI and combined Issue evidence.

## Issue57 /8038223521 - signed eligibility interface, OFF

Dependent on #83. Local disposable PostgreSQL fixture --pilot-flow passes 16 new checks within 55. Synthetic loopback only, two in-process trust roles. No live identity custody, host, tenant installation or vendor claim. Prior managed-role STOP unchanged. See dependent PR and combined Issue result for exact CI.

## Issue57 /8036761874 - offline preparation, pilot OFF

See docs/issue57-8036761874.md. Nine role terms, private operator bootstrap and fleet budget modeled. Synthetic PG18 passed 39 checks. STOP preserved. Coordinator 8037604837 confirmed exact active admin and outward ADMIN edge. Local pins absent. Delegation reproduced, no managed exception. Publisher LOGIN blocks serving. No replay or activation.

## Issue57 /8034198789 — DB tenant isolation fixed; live role safety STOP (2026-12-24)

Owner confirmed the consolidated read-only scope and supplied the exact private personal administrator selector. New803419 record, no old P2024/window replay. One private Prisma request succeeded strict client/backend TLS, expected role and READ ONLY, then STOP at composite narrow-role safety check;1.636s, callback1/own metadata1, no physical/extra ACL/RLS qualification or inferred subflag. Approved complete CRM auth/reader profiles remain missing; exact principal lookup not executed, IDs/status UNKNOWN. No fallback or live change.

- DB-level immutable tenant/named-auth policies plus restrictive fences and actual serving validation implemented; required auth16/reader31 unchanged. Fresh schema55/TLS/Prisma21 checks/14 phases PASS48.234s (A4; A3 proof retained);10 focused units/TypeScript PASS. Separate existing-reader policy-only upgrade and safe NOLOGIN stop retain baseline/grants/narrow fences; no fullpair installer on existing reader.
- Executable v4 prebuild project/credential-set installation closes deployment-ID supply cycle, verified by real Node/Edge paths; v2/v3 preserved.18 tests PASS; authoritative existing-hosted all-revision admission/headroom and isolated inputs still unverified, no always-on owner-PC assumption.
- Root combined79 guards and standalone TLS helper PASS. New qualified15-case chain PASS109.265s, then5 telemetry/query-boundary units and zero-network13/8-pin validation PASS. Independent combined review and exact final HEAD/CI belong to dependent Draft PR and Issue result; no vendor success inferred.
- [Combined result/next operations/recovery](docs/issue57-8034198789-result.md), [actual sanitized receipt](docs/issue57-8034198789-receipt.json), [DB scope proof](docs/issue57-8034198789-db-scope.md), [hosted installation](docs/issue57-8034198789-hosted.md). All owned PostgreSQL/Prisma/relay jobs stopped. TestRezidents OFF; Production/roles/grants/policies/credentials/SSL/env/merge/deployment/provider/Runner/R1/R2/Stripe/cost/storage unchanged. PR30/backlog preserved.


## Issue57 / coordinators8031799142 +8031920168 — prepared, live qualification UNKNOWN (2026-12-24)

The new owner authorization8031920168 was used after full offline preflight; it was not requested again. One logical private-runtime Prisma request returned UNKNOWN/P2024 in1.259s. Complete approved local CRM web-auth/reader profiles were missing, not observed live NOLOGIN. Current remote TLS/role/physical target remain UNKNOWN. The new intent/result/executed sources are frozen; neither this nor the older closed window was reopened. No callback counters existed in the executed version; the later synthetic latency result is not proof of the actual remote cause.

- Implemented actual Windows/stdin/Node/real-Prisma/strict-TLS pipeline with source, provenance, runtime/library.js and CA pins. Final A5:15 cases PASS76.594s plus10 focused tests; corrected bounded pool acquisition and raw encrypted delay test. Corrected zero-network approved-profile preflight passes12 source/self pins and8 provenance pins, no Prisma import or record change.
- Actual serving registry now has one typed auth and one reader; exact named administrative principal/current organization/session/demo guards remain. Fresh A8:14 integration checks and14 supervisor phases PASS51.968s,7 focused tests, TypeScript PASS. Transactional review-only exact16/31 setup/rollback and auth-only reader-preserving operations prepared; no live grants or credential creation.
- Real Node/Edge build identity and explicit v3 session-Pooler namespace/username binding integrated. Both combined449-source actual Next builds PASS with MCP OFF;14 focused build/config/Edge checks,73535 artifact traces, no identity in79 client files. Independent review has no unresolved blocking source findings. Historical baseline446 remains intact, with an explicit4-replacement/3-addition source-preservation manifest.
- Existing Vercel plus a separately qualified existing Supabase Pooler is a candidate, not established fleet capacity or a demonstrated deployment/profile/receipt supply process. Do not assume continuous owner-PC hosting. Exact profiles/principal/release/privacy/retention, current route and effective all-revision capacity remain gates. TestRezidents and real vendor acceptance remain OFF/unverified.
- [Combined result and concrete next operations/rollback](docs/issue57-8031920168-result.md), [sanitized original receipt](docs/issue57-8031920168-receipt.json), [independent review](docs/issue57-8031920168-review.md). Exact final HEAD and inspected CI belong to the dependent Draft PR/single combined Issue57 reply; execution receipts retain their pre-publication scope.
- All owned synthetic PostgreSQL/Node/relay/build jobs stopped. No Production mutation, migration, role/grant/SSL/env/deployment/merge, provider/model/tunnel call, cost, Stripe, installed Runner/R1/R2 or storage delivery replay. PR30/backlog preserved. Historical sections below retain their original scope; accepted80 is13055d66970158fc9208be46f9e8ee1e2e192e51.


## Issue57 / coordinator8030395713 — single window closed, offline continuation (2026-12-24)

Approval8027322151 was already valid; it was not requested again. Local intents/receipts and latest Issue57 replies were checked. One attempt started11:15:08.7166154Z and ended11:15:10.4692979Z (UTC bound1.753s, stopwatch1.679s), UNKNOWN before network, zero DB invocations/SQL/business/auth/other-session queries. The operator helper's overstrict PEM-byte pin refused; separate OFFLINE X509 comparison found identical DER certificates1/1 despite different file serialization. This is not a live TLS failure or PASS. Original private intent/receipt and executed sources are frozen; the window was not reopened/retried.

- Corrected preparation compares exact DER certificate sets and pins actual selected file bytes, without changing CA files or settings. Only offline tests apply to the correction. [Single sanitized result and scope](docs/issue57-8030395713-result.md), [frozen outcome](docs/issue57-8030395713-receipt.json).
- Accepted79 `e04c8150fe119f28cfe9cf2af47597fd80207311` and all446 app files remain unchanged. Full synthetic acceptance was not repeated. The new dependent candidate adds standalone build-identity, durable fake-process admission and own-session metadata/CA preparation modules/tests; actual app integration/Job/real drain/HTTPS still separate. [Platform facts and supported alternative](docs/issue57-8030395713-platform.md).
- Official documentation supports build/runtime deployment identity in a hosted source build; immutable binding is a solvable design task, not a proven platform restriction. Available all-revision fleet capacity is UNKNOWN. A bounded existing-owner-hardware pilot is the concrete alternative; no tunnel or service was started. Exact candidate HEAD/scoped CI belong to its PR and final Issue57 receipt.
- Existing local private-runtime custody is available; last local CRM reader record says NOLOGIN, with no approved dedicated web-auth profile. Live roles/target/TLS/ACL/RLS/publisher/fleet facts remain UNKNOWN; no owner/app fallback. Do not request the consumed permission again or replay the window. Any later separately named verification follows completed local preparation and exact scope, not an automatic retry.
- TestRezidents remains OFF. No Production change, new service/cost, deployment/merge, live SQL/role/grant/SSL/env mutation, Runner/R1/R2/Stripe or previous storage delivery replay. #30/backlog preserved. Historical sections below retain their original scope; the earlier pending-approval wording was superseded by recorded8027322151 and this consumed attempt.


## Issue57 / coordinator8027132641 — dedicated profile implemented, live OFF (2026-12-24)

This code candidate retains accepted77 `8fe6a3b29e43feddc8343f7c5f47516e14a053e2` and78 `252d086690a7af7cd29aeb469777f4c884322a3b` on released62/main baseline `672f3cb2301c27ab1a4963cf912dd6378a14a4a0`. Historical evidence below is preserved, not re-labelled. The inherited32/33 assertion was separately fixed in78 (accepted34/34 plus5 guards); no old failure receipt was overwritten.

- NEW dedicated-readonly-v1 profile implements a remote-target auth/canonical-ingress path, strict default OFF, no legacy Production activation or main-datasource/client fallback. It uses its own secret and Secure/HttpOnly/host-only cookie, approved actor/tenant queries and separate16-column auth source; auth and31-column Analytics reader attest the same physical CRM target, private store a different DB. CA/hostname, role/session/ACL/RLS and shared-demo checks fail closed. Review-only auth SQL includes exact role-bound SELECT policies; no runtime DDL or global RLS/TEMP change.
- Capacity is pinned/current and must cover every Node runtime isolate/function/worker across all revisions and backend-drain overlap. Client/runtime Symbol registries prevent duplicate pools across Next bundles. For two synthetic isolates, CRM bound4 and private bound4; observed auth2/reader2/private3/publisher0. Third admission refused before spawn. Private pool2 and bounded outer admission preserve nested ledger operations; publisher is NOLOGIN with0 sessions while serving. These are synthetic facts, not an actual Vercel capacity claim.
- Final actual profile integration **PASS174.813s** through the owned verified HTTPS test transport and strict-TLS PostgreSQL. Actual Next password/OAuth/PKCE/consent, catalog/summary10/5, tenant/current-role/demo/pin/revoke/restart and quota controls passed. Browser3 actual password forms at1440/390, safe returns and native form consent continuation passed through CDP-to-verified-NodeTLS relay. No native Chromium certificate-trust or vendor attestation. [Executable candidate and receipts](docs/issue57-8027132641-profile.md).
- Shared login quotas30 global/10 account per minute returned429 on both instances; 2KiB/2s body guard and dedicated cookie protect the pilot boundary. Server Journal observed catalog allowed3, summary allowed14/denied2 and transport denied9; no tokens/bodies/identities in public output. All owned application/Job/PG endpoints stopped. Earlier attempts remain REFUSED, with their actual partial scope preserved.
- All15 Analytics files,55 migrations and10 accepted77 isolated-mode/harness files remain unchanged; no package/schema/Next-config change, no66 import/worker or global cutover work. Legacy Production-positive HTTPS test is intentionally retired in favor of expected refusal plus standalone TLS/helpers; the NEW full profile has its own actual Next integration test. [Independent review](docs/issue57-8027132641-review.md).
- Build/type checks,19 new scoped controls, artifact exclusion and133-source-pin preservation passed locally. New dependent-base CI verifies changed profile/baseline scopes; exact final HEAD/results belong to the code PR and single Issue57 receipt. Reuse accepted77/78 and storage/backup evidence within original scope; never repeat the accepted storage delivery or archive upload.
- **TestRezidents remains OFF.** Actual target/CA/role bindings, separate dedicated origin/input custody, authoritative hard admission/available capacity, approved immutable disclosure and applicable named MCP consent remain live gates. The external contract hard-instance-admission-v1 is not an assertion that the existing Vercel plan supplies a qualifying limit. Unknown or unsupported topology/capacity must refuse activation; a live C1/hosted/vendor PASS cannot be inferred.
- The next external decision is the explicit30-minute read-only verification only, using existing approved targets/identities and own technical metadata/configuration. It authorizes no business rows, new auth SQL/credentials/grants, provider call, deployment, environment mutation or global SSL/R1/R2 work. [Exact approval boundary](docs/issue57-8027132641-external-window.md). Current task execution did not grant that separate approval; no external window was run.
- No Production access/change, paid provisioning, merge/deployment, real role/grant/SSL change, Stripe, installed Runner switch or storage replay. Branch auto-deployment is disabled. #70 NEVER MERGE/DEPLOY; #30/backlog preserved. AGENTS carries the scope; Issue57 stays open for actual external gates.

## Issue57 / coordinator8009095144 — isolated execution completed (2026-12-23)

This section records the new code candidate on exact MCP65 `a3e3e18f22acf1a266d6d43eb1bc6b58a3e7b324`, Analytics64 `13cf12758b291990714907521163209ecad86cb5`, released62/main `672f3cb2301c27ab1a4963cf912dd6378a14a4a0`. GitHub refs were rechecked; no Production connection was used. Historical sections below retain their original scope/dates.

- Actual exact66 local individual-document storage trial: **PASS**, one1KiB probe, two fake tenants, one actual delivery batch total, final60.37s. Commit-before-effect, rollback/refusals/restart binding and terminal cleanup verified. Auth context was explicitly stubbed; PG/local adapter/handler/CLI were actual. This is not hosted storage proof. Old76 STOP at `61beb255b731432d5ffb7938326d51e68e0de5a5` and durable never-replay ledgers remain intact. [Storage evidence](docs/issue57-8009095144-storage.md).
- New default-OFF local pilot candidate: actual Next password login, isolated16-column auth reader, separate31-column Analytics reader/private store, pinned immutable releases, k=5 and consent/demo checks retained. Final local HTTPS run **PASS99.469s**, tools10/5, current permissions/session, isolation/revoke/restart and strict CA/hostname refusals; Job active0 and PG stopped. HTTPS API/SDK coverage and separate HTTP Chromium coverage are distinct; no real provider or hosted-path claim. [Executable candidate and evidence](docs/issue57-8009095144-pilot.md).
- Existing55-migration schema suffices for this path; actual66 DocumentCleanupJob is absent. #66/cleanup worker, global runtime-role replacement, global downtime and global E1 are not imported code prerequisites. A qualifying verified route for **auth + reader + private** is still mandatory. Existing Pooler/E1 and current62 actor/input remain unresolved; R1/R2 and installed Runner were not touched.
- Build/type checks and affected offline controls passed. Expanded inherited regression run is **32/33**, with one unchanged stale security-test source-shape assertion, not a new candidate failure; it is not labelled PASS. [Exact result](docs/issue57-8009095144-regressions.json). New-head CI and accepted64/65 CI are separate evidence; final exact HEAD/run results belong to the code PR and the single Issue57 execution receipt.
- **TestRezidents remains OFF.** The new auth mode explicitly refuses VERCEL/non-synthetic/non-loopback targets; it is not a deployable live adapter or live SQL approval. Remaining concrete work: reviewed hosted auth target/role/profile and canonical-origin binding, actual supported verified route/capacity, approved disclosure/pin custody and named personal-provider MCP consent. Notification consent does not authorize MCP disclosure. [Independent review](docs/issue57-8009095144-review.md).
- Smallest external decision: a proposed30-minute read-only verification of the already selected CRM/private targets, supported route/topology and per-process/fleet connection budgets, using existing authorized identities and own technical metadata only. No CRM content, deployment, new roles, global SSL switch or new service; existing-capacity eligibility must be confirmed, with STOP on unknown scope/capacity. This is not permission to activate the live pilot.
- Only local disposable runtime was started; it is stopped. No Production access/change, provider calls, live grants/migrations/SSL/env/deployment/merge, archive replay, Stripe, installed Runner switch or new paid service. MCP stays OFF outside isolated tests; #70 NEVER MERGE/DEPLOY; #30/backlog preserved. Autonomy boundaries are persisted in AGENTS.md. Issue57 remains open for external gates.

## Case status filter candidate — 2026-12-23

Existing case rows may store a default translation absent from the tenant's
status catalog. Resolve only unambiguous built-in aliases for list counts,
filters, bulk validation and the new-case form. No data rewrite or migration.
See CASE_STATUS_PASS in framework browser CI. Release requires owner approval.

## Password demo isolation candidate — 2026-12-22

Before enabling shared access, verify the existing user and tenant privately.
Set server-only SHARED_DEMO_BINDING to the exact organizationId:userId pair.
Never configure anonymous conference access for this purpose. Preserve the
credential hash and all assignments. Require a separate named admin for MCP.
Confirm the built app gives this login only a demo session, rejects old admin
sessions, blocks reset and settings, and retains list access. Keep the demo
binding across deployments. A rollback to a version without this protection
would restore the original privileges. Keep MCP off until isolation is verified.
No changes to live configuration or database are implied by this note.

NOTIFICATIONS — PRODUCTION COMPLETE

Development 12 completed on 2026-10-11. Application merge `4adbf2f3e73aa54c38ee7e84e2f4ca266e0454e2`, Production deployment `dpl_He27oNwevfbt1KDc4sB2XyjUV7uU` READY. This documentation follow-up records the verified rollout; application code is unchanged. Canonical evidence: [notifications-production-complete.md](docs/notifications-production-complete.md).

- Notification Center, personal event preferences, Mine/Team scope, privacy, dedupe, read/unread and badges.
- Owner/Admin organization master switch; existing and new organizations default OFF. Activation watermark prevents historical/off-gap backfill.
- Only TestRezidents enabled: ON=1, OFF=22. Final watermark `2026-10-11T10:27:00.154Z`. Do not enable customer organizations without their explicit opt-in.
- Web Push remains per-user opt-in. Existing User16 iPhone subscription and all existing preferences/read state preserved. Phase 3A assignment events and Phase 3B scheduled events retain access checks and the verified iPhone fallback.
- Candidate-first queries select only eligible occurrences in enabled organizations. No full entity hydration or continuation for empty runs.
- QStash EU: frequent Task/Lead `*/15 * * * *`; daily Case +7/+1 `0 6 * * *` (08:00 Warsaw summer / 07:00 winter), date calculations Europe/Warsaw. Exactly two active schedules; old pilot PAUSED. GitHub manual fallback only.
- Three consecutive real automatic frequent runs: 10:30, 10:45, 11:00 UTC, HTTP 200, one delivery/page each, zero continuations. Daily automatic execution N/A at completion: next run 2026-10-12 06:00 UTC; daily configuration and isolated regressions PASS.
- Static current-data cost projection 97/day normal, 291/day with two retries, Free capacity 1000/day. Reassess when opted-in organizations/candidates grow.
- Fresh private public-schema backup validated; guarded additive migration applied, 50 migrations / pending0 / failed0. Old application + new DB smoke passed before deployment.
- Post-deploy isolated suite 261/261, UI 12/12, TypeScript, Prisma validation, full migration chain and DB-write-free build PASS. Observed Production errors/5xx, duplicates and non-enabled organization events: zero.
- Temporary QStash setup GitHub secret deleted after the two configuration-only runs. Existing cron secret and Production sensitive token unchanged; no credential values in reports.

Updated after the verified notification production rollout on 2026-10-11.

## Start Here

```text
Continue maintenance and scoped development of LegalHub CRM.

Application root:
C:\Users\verbe\Documents\Codex\2026-06-15\legalhub-crm-crm-c-users-verbe\work\legalhub-integration

Before editing:
1. Read PROJECT_STATE.md and this HANDOFF.md.
2. Read the task-specific canonical documentation.
3. Run git fetch origin, git status --short --branch, and inspect recent log.
4. Treat the repository and current production state as the source of truth.
5. Do not read or expose secrets.
6. Do not run migrations, seeds, or backfills unless explicitly authorized.
7. Preserve assignedToId (User/access) and employeeId
   (Employee/business responsibility) as separate concepts.
```

## Current Production

```text
URL: https://legalhubcrm.com
branch: main
production application commit: 4adbf2f3e73aa54c38ee7e84e2f4ca266e0454e2
application rollout deployment: dpl_He27oNwevfbt1KDc4sB2XyjUV7uU
status after rollout: READY
```

The current notification application and additive migration are deployed. The latest documentation follow-up records the rollout without changing application code.

## Forgot Password — Production Complete

Accepted production state:

```text
production main/application commit: af4ed41df056676712917091e75fbd0602d8eef4
production deployment: dpl_FUvk2hDgX8nqaUJ6nxaCcPQsWyVj
migration: 20260923221500_secure_password_reset
migration result: applied successfully
production migrations: 47 applied, 0 pending, 0 failed
```

Implemented and deployed:

- Forgot Password and Reset Password pages.
- Resend email delivery.
- Cryptographically secure reset tokens with only token hashes stored in the
  database.
- 30-minute expiry, single-use enforcement, and previous-token invalidation.
- Account-enumeration protection and persistent rate limiting.
- `User.sessionVersion`, including session invalidation after self-service and
  admin password changes.
- Password-reset audit events and shared email normalization.
- RU / UA / PL recovery flows.

Production E2E verification passed for real email delivery, the production
reset link, first reset completion, rejection of the old password, login with
the new password, rejection of token reuse, session invalidation,
unknown-email protection, and rate limiting.

Final QA: security regression 79/79 PASS; tenant isolation PASS; mobile
390/414/430 PASS; desktop 1440 PASS; runtime errors 0; browser errors 0;
HTTP 5xx 0. The fresh verified pre-migration `public`-schema backup is retained
outside Git.

## Staff Routing V2 — Complete (Development 10)

Staff Routing V2 is active in Production. The accepted implementation includes:

- Explicit CRM User ↔ Employee identity.
- Staff Scope `ALL` / `MINE` / `EMPLOYEE` across Leads, Cases, Tasks, and
  Calendar, with an organization visibility setting and compact
  `StaffScopeControl`.
- Multi-Employee channel routing with persistent server-side round-robin and
  a concurrency-safe cursor; channels and organizations have independent
  routing state.
- Protection against routing to unlinked Employees and unified
  routing/settings Save UX.
- Responsive Settings and Leads filter fixes.

Production DB: the V2 expand migration is applied;
`LeadChannelRouteMember` and `nextPosition` are active. The legacy
`LeadChannelRoute.employeeId` column is intentionally retained; contract
cleanup has **not** been done. **Do not remove it yet.** Consider a separate
contract migration only after a stable production period and explicit
confirmation that no old code path depends on it.

Final Staff Routing V2 QA: 55/55 regression tests PASS; security, Lead
visibility, tenant isolation, and restricted access PASS; mobile 390/414/430
and desktop 769/1024/1440 PASS; page horizontal overflow 0;
browser/runtime errors 0.

## Mobile UX Rollout — Complete

The accepted Mobile UX chain is fully implemented and deployed:

- Dashboard
- Leads
- Cases
- Clients
- Lead Detail
- Case Detail
- Client Detail
- Tasks
- Stages
- Calendar
- More bottom sheet

Responsive contract:

```text
mobile:  <= 768px
desktop: >= 769px
fixed mobile navigation: Пульт | Ліди | Справи | Клієнти | Ще
```

Canonical handoff material:

```text
legalhub-os/mobile-ux/MOBILE_UX_SPEC.md
legalhub-os/mobile-ux/MOBILE_UX_QA_REPORT.md
legalhub-os/mobile-ux/mockups/
```

Use those files for maintenance decisions. Do not create a new competing
mobile specification or continue a broad redesign without a new owner-approved
scope.

## Accepted QA Baseline

```text
360px sanity                   PASS
390px                          PASS
414px                          PASS
430px                          PASS
desktop 769 / 1024 / 1440      PASS
Light / Dark / Slate           PASS
RU / UA / PL                   PASS
Full / Restricted permissions PASS
Security regression            PASS
Lead visibility regression     PASS
Production smoke               PASS
```

Final production verification covered all 11 mobile surfaces, desktop
regression, fixed navigation and active states, More bottom sheet, safe
list/detail and save/edit flows, Task sticky Save, Case/Client relations,
Calendar timed values, date-only all-day labels, and overflow checks.

## Security And Data Handling Baseline

Already present in production and not optional:

- Security/GDPR hardening.
- Private/authenticated document delivery through the authorized LegalHub
  endpoint.
- Tenant isolation and restricted permission enforcement.
- Safe user projections, backend guards, same-origin checks, security headers,
  upload/path/URL protections, masked credentials, and Meta signature checks.
- Lead responsible visibility fix.

The controlled Lead responsibility backfill was completed earlier in
production. **Never repeat it as a setup step or rollout task.** The final
Mobile UX rollout required no schema migration, seed, or data backfill.

Do not include secrets, provider credentials, storage identifiers, permanent
provider URLs, password material, tokens, or connection strings in logs,
documentation, URLs, HTML, API output, commits, or chat responses.

## Critical Assignment Invariant

```text
assignedToId -> User.id      access ownership / restricted visibility
employeeId   -> Employee.id  visible business responsibility
```

Do not substitute one for the other. Restricted access and tenant isolation
must continue to use the established access rules even when the visible
Employee changes. Employee ↔ CRM User identity is explicit; never guess links
from names or combine these fields.

## Safe Build And Database Rules

`npm run build` runs `prisma generate && next build`; migration deployment is
a separate guarded workflow. Confirm the target and environment isolation
before any database operation.

Never run the following merely to inspect the project:

- production migrations;
- Prisma schema pushes;
- seed scripts;
- historical or responsibility backfills;
- destructive document cleanup.

## Next Work

The Mobile UX programme, Development 10, and Forgot Password rollout are
closed. Development 09 remains the Maintenance / Small Fixes development
thread. New findings should be opened as small, independent
maintenance/refinement tasks with a clear screen, breakpoint, expected
behavior, permissions impact, regression scope, and deployment gate. Keep
production unchanged until the user explicitly approves a deployment.

For every follow-up:

1. Start from current `origin/main` unless the task names another base.
2. Preserve the approved mobile shell and the desktop layout.
3. Reuse existing business logic, APIs, permissions, and theme/language
   mechanisms.
4. Verify only the affected area plus proportionate mobile, desktop, access,
   and security regressions.
5. Stop before production unless deployment is explicitly authorized.

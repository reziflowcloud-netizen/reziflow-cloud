## 8099204882 · PR #104 hosted organizations

The separate /organizations issuer supports signed admission and independent ChatGPT and Claude permissions. Follow [hosted admission and consent](tenant-sandbox/README.md#hosted-admission-and-consent) in the companion CRM release. The TestRezidents issuer, client identities and consent text stay unchanged. Local CI uses synthetic clients and does not establish a live provider connection. Earlier loopback-only notes below describe the previous candidate.

# Project State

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

## Earlier milestones (historical)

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

Last updated against the production repository state by Codex: 2026-10-11.

## Project

LegalHub CRM is a multi-tenant SaaS CRM for legalization and immigration
agencies in Poland. The Next.js application contains the public site,
registration and legal pages, organization administration, and the internal
CRM.

```text
Application root:
C:\Users\verbe\Documents\Codex\2026-06-15\legalhub-crm-crm-c-users-verbe\work\legalhub-integration

Repository:
https://github.com/reziflowcloud-netizen/reziflow-cloud.git

Production:
https://legalhubcrm.com
```

## Current Production State

The approved Mobile UX, Staff Routing V2, Forgot Password and Development 12 Notifications rollouts are in production.

```text
branch: main
production application commit: 4adbf2f3e73aa54c38ee7e84e2f4ca266e0454e2
application rollout deployment: dpl_He27oNwevfbt1KDc4sB2XyjUV7uU
deployment status at rollout verification: READY
```

The current notification application and additive migration are deployed. The latest documentation follow-up records the rollout without changing application code.

## Architecture

- Next.js 14 App Router application with React 18 and TypeScript.
- Route handlers under `src/app/api` provide the application API.
- Prisma 5.22 is the ORM; PostgreSQL is the configured datasource.
- Authentication uses a signed JWT in the `auth-token` cookie.
- `organizationId` is the tenant boundary used by application queries.
- `src/lib/apiScope.ts` applies restricted-user filtering.
- Organization feature and integration settings are stored in the
  `Organization.settings` JSON field.
- Tailwind and shared styles in `src/app/globals.css` provide the visual layer.

Important build behavior:

```text
npm run build
  -> prisma generate
  -> next build
```

Migration deployment uses a separate guarded workflow. A routine build must
not invoke migration, seed, or backfill commands. Verify database environment
isolation before any database-aware local QA.

## Forgot Password — Production Complete

The production rollout is complete and accepted:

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
- Cryptographically secure reset tokens; only the token hash is stored in the
  database.
- 30-minute expiry, single-use tokens, and previous-token invalidation.
- Account-enumeration protection and persistent rate limiting.
- `User.sessionVersion` and session invalidation after self-service or admin
  password changes.
- Password-reset audit events and shared email normalization.
- RU / UA / PL recovery flows.

Production E2E verification:

- Real email delivered: PASS.
- Production reset link: PASS.
- Password reset: PASS.
- Old password rejected: PASS.
- New password login: PASS.
- Token reuse rejected: PASS.
- Session invalidation: PASS.
- Unknown-email protection: PASS.
- Rate limiting: PASS.

Final QA: security regression 79/79 PASS; tenant isolation PASS; mobile
390/414/430 PASS; desktop 1440 PASS; runtime errors 0; browser errors 0;
HTTP 5xx 0. A fresh pre-migration `public`-schema backup was created, verified,
and retained outside Git.

## Staff Routing V2 — Production Complete (Development 10)

The accepted feature is active in production:

- Explicit CRM User ↔ Employee identity links.
- Staff Scope `ALL` / `MINE` / `EMPLOYEE`, controlled by an organization
  visibility setting, across Leads, Cases, Tasks, and Calendar.
- Compact shared `StaffScopeControl`.
- Multiple Employees per channel; persistent server-side round-robin with a
  concurrency-safe cursor. Routing cursors are channel-independent and
  organization-independent.
- Unlinked Employee routing protection and unified routing/settings Save UX.
- Responsive Settings grids and Leads filters, with zero page-level horizontal
  overflow at the accepted mobile and desktop widths.

Production DB state: the V2 expand migration was applied;
`LeadChannelRouteMember` and `nextPosition` are active. Legacy
`LeadChannelRoute.employeeId` is intentionally retained. Contract cleanup has
**not** been done. Do not remove this column yet. Consider a separate contract
migration only after a stable production period and confirmation that no old
code path depends on it.

Final accepted QA: 55/55 regressions PASS; security, Lead visibility, tenant
isolation, and restricted access PASS; mobile 390/414/430 and desktop
769/1024/1440 PASS; page horizontal overflow 0; browser/runtime errors 0.

## Mobile UX — Production

The approved responsive Mobile UX is fully implemented and deployed.

Breakpoints:

```text
mobile:  <= 768px
desktop: >= 769px
```

Implemented mobile screens and shared surfaces:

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

The fixed mobile bottom navigation is exactly:

```text
Пульт | Ліди | Справи | Клієнти | Ще
```

The More bottom sheet contains the secondary navigation, language controls,
theme controls, current-user context, and logout. Existing permission rules
control which destinations and actions are available. Desktop layout remains
the existing desktop CRM presentation at 769px and above.

Canonical Mobile UX documentation:

```text
legalhub-os/mobile-ux/MOBILE_UX_SPEC.md
legalhub-os/mobile-ux/MOBILE_UX_QA_REPORT.md
legalhub-os/mobile-ux/mockups/
```

The canonical mockup directory contains the approved 11-screen handoff set.
Do not recreate competing copies or treat older chat screenshots as a newer
source of truth.

## Mobile UX Verification Snapshot

Final accepted verification results:

- 360px sanity: PASS
- 390px: PASS
- 414px: PASS
- 430px: PASS
- Desktop 769px / 1024px / 1440px: PASS
- Light / Dark / Slate: PASS
- RU / UA / PL: PASS
- Full and restricted permissions: PASS
- Security regression: PASS
- Lead responsible visibility regression: PASS
- Production mobile and desktop smoke: PASS
- Browser/runtime errors during final production smoke: 0

The production smoke covered navigation, active states, the More sheet,
list-to-detail navigation, safe no-op detail saves, Task editing with the
sticky Save action, client/case relations, Calendar timed events, date-only
all-day display, and mobile overflow checks.

## Security And Access State — Production

The following are already deployed and must be preserved:

- Security/GDPR hardening.
- Safe user projections and backend permission/configuration guards.
- Organization isolation and nested IDOR protection.
- Same-origin mutation protection and security headers.
- Path traversal, remote-document URL, SSRF, and upload validation controls.
- Masked integration credentials and Meta webhook signature validation.
- Private/authenticated Cloudinary document delivery through LegalHub file
  endpoints; provider identifiers and permanent provider URLs must not be
  exposed to unauthorized frontend/API consumers.
- Lead responsible visibility fix for restricted users.

A controlled production backfill for Lead responsibility was completed before
the Mobile UX rollout. **Do not run that backfill again.** No migration,
backfill, or seed was part of the final Mobile UX production rollout.

## Assignment Model: User vs Employee

This distinction is security-sensitive and remains intentional:

```text
assignedToId -> User.id      (access ownership / restricted visibility)
employeeId   -> Employee.id  (visible business responsibility)
```

- Lead and Case can contain both fields.
- Client and Task use `assignedToId` for their existing ownership behavior.
- Restricted access must continue to use the established access scope and
  must not be inferred only from the visible Employee value.
- Lead conversion carries Employee responsibility and User access ownership
  separately.
- Employee ↔ CRM User identity is now explicit. Do not infer links by name or
  merge the responsibility and access fields casually.

## Implemented Product Areas

- Public landing, conference landing/demo flow, pricing, registration, login,
  contact, legal, and data-deletion pages.
- Multi-organization users, roles, restricted access, super-admin organization
  management, plan limits, trials, overrides, and referrals.
- Dashboard metrics, dynamics, recent records, upcoming events, and quick
  start/tutorial actions.
- Leads with configurable organization statuses/colors, sources, filters,
  responsibility, communication data, reminders, conversion, and bulk actions.
- Clients with contact/profile data, phones, responsible ownership, cases,
  custom fields, imports, and exports.
- Cases with services, statuses, responsibility, payments, comments,
  documents, MOS/correspondence data, important dates, and custom sections.
- Tasks, priorities, Calendar, Stages, notifications, and reminders.
- Organization settings, integrations, employees, services, statuses, fields,
  storage, import/export, and tutorial visibility.
- Conference tracking/reporting and the secure shared demo flow.

## Operational Rules

- Never expose or commit `.env` files, passwords, API keys, tokens, connection
  strings, JWT secrets, or integration credentials.
- Preserve tenant scoping and restricted-user filters on every read and write.
- Do not expose storage provider URLs or identifiers in public/API responses.
- Do not run Prisma migration, seed, or historical backfill operations without
  an explicit task naming the target environment.
- Production changes require a separate explicit deployment instruction.
- Keep desktop behavior visually stable unless a task explicitly targets it.

## Next Development Approach

The large Mobile UX redesign, Development 10 (Staff Routing V2), and Forgot
Password rollout are complete. Development 09 remains the Maintenance / Small
Fixes development thread. Scope each future finding as an independent
maintenance/refinement task. Preserve the accepted navigation, responsive
structure, routing semantics, authentication behavior, business logic, tenant
isolation, and permissions unless a new task explicitly authorizes a change.

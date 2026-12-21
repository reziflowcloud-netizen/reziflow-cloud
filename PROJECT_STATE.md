# Project State

## Production release preparation - 2026-12-21

Current report: [release candidates, actual gates and sequential permissions](docs/production-release-20261221.md). ONE authorized private Micro now exists: legalhub-mcp-private, ubxqqhveaitnsdeicjva, eu-west-1, PostgreSQL17.12, actual LegalHub Pro organization btgxrccchaawdnkvzbpo. Data API OFF, private SSL Enforcement ON after restore. Existing CRM and Kitchen untouched. No new billing or credential-entry confirmation needed.

Private bootstrap PASS: tables8/all FORCE RLS, policies11, roles2 NOLOGIN/no admin or memberships, runtime DB CREATE/TEMP and schema CREATE denied. Owner profile sealed/validated locally, no secret output. Actual strict Prisma Session5432 and Transaction6543 cold/warm/backend TLS TRUE; transaction pgbouncer=true required. Initial provider empty-baseline physical restore PASS, reviewed bootstrap reapplied. Live empty private cloud logical dump->fresh local exact schema restore and DPAPI backup recovery PASS. Separate local nonempty synthetic restore preserves pins2 and revokes before runtime. [Actual evidence](docs/evidence/mcp-private-store-20261221.json). Post-bootstrap provider snapshot and off-machine key/pin custody remain pilot gates.

Next16.5.3 includes published16.5.2 security fixes. Exact candidates: #37 b29389218a85d3ccac2a60814b1beea81c4e532b; #34 14a8511357455854ed3a0034cd52d39a8e879ada; #35 7cdc8a05a9d37dbb910ef8be8c6096181b704d73; #36 60eeb54fdc4c9675bcc3eec3f85b047896688d35. Exact CI maintained on PRs. #33 contains their union for compatibility review; release its remaining operator/docs diff LAST.

Outbox actual restricted PostgreSQL12/12 and Runner14 outbox+11 policy/129 structure checks PASS; no grant/history-policy widening. Remaining: actual deployed CRM client trust inventory, worker/provider/original-store operating rehearsal, external key custody and named pilot consent. [Separate Nano-to-Micro plan](docs/crm-nano-micro-20261221.md) retains identical hourly rate; resize NOT performed.

MCP remains OFF. Remote main3bfbb18f0af614d6849667308f046679eb95000e unchanged. No CRM Production merge/deploy/env/roles/SSL/migration/PREFLIGHT/APPLY or installed Runner change. Accepted vendor trial and historical audit NOT repeated. PR30/backlog preserved.

Earlier dated sections below are historical.

## Production readiness - 2026-12-15

Production remains `3bfbb18f0af614d6849667308f046679eb95000e`. No Production
changes, merge/deployment, migrations/PREFLIGHT/APPLY, Vercel environment,
SSL Enforcement, roles/grants, paid service or installed Runner change. PR30 and
other backlog preserved. Historical audit remains CLOSED/PASS1379/330/329,
foreign/dangling links0; two same-tenant differences untouched, no repeat audit.
Accepted actual ChatGPT/A10 and Claude/B5 trial was not repeated; old environment
remains stopped. New localhost SDK tests cover only the new permanent adapter.

[Unified readiness/release/rollback/owner decisions](docs/production-readiness-20261215.md)
is the current report. Production is **not GO**: announced Next Dec15 patch,
deployed-client trust inventory/Pooler backend Enforcement-on proof,
private store/key/backup/staging and explicit pilot consent remain gates.

- Draft37 security baseline: `06dc6f1a5f635359583d2bcfe1ce4c08b5299f3e`.
  Next16.5.1/React19.3.1, known dependency audit0, real CRM login/browser,
  async API compatibility and private artifact exclusion; separate release first.
  Official scheduled security patch is not yet published at the last check.
- Draft34 Analytics: `aeb69f65ad0e746f387a436931ad0c74a1c2d306`,
  Initial pin/privacy CI49571822015/49571822077 PASS; latest CI on PR. Immutable v2/k5/joint suppression unchanged;
  pinned release refuses missing/tampered data. Offline longitudinal review and
  once-only closed-month flow proposal remain unactivated, with small-org limits.
- Dependent Draft35 MCP: `b7a533604663a45f0e3676d6e5adb95bc6a83da4`.
  Prepared `https://legalhubcrm.com/api/legalhub/mcp`, default OFF, same-origin
  owner consent, strict SQL identities, separate private store, persistent keys,
  resource/PKCE/revocation, immutable pins, no preview/Production fallback.
  New hosted built-Next SDK QA PASS A10/B5, restart, grants/pins/isolation/revoke;
  this is not another vendor trial. Exact latest CI is on the Draft PR.
- Draft36 atomic deletion: `77c1e33bc120299ba9e926cef83eba080404daea`,
  Initial CI49579369471/49579369392 PASS; final Next16-compatible CI on PR. Actual restricted PostgreSQL11/11. Client/
  Case/Organization and individual document/comment attachments enqueue encrypted
  cleanup atomically; web never removes files inline. Separate worker/RLS profile;
  no direct history DELETE or blanket outbox grants. Existing FK history policy
  retained. New additive migration is unapplied; exact bytes retained on Windows.
- Draft33 integrates all feature code for final CI and prepares the operator/docs
  diff, to release last. Runner closed exact SQL/RLS contract, privilege-drift
  sealing and real restricted-role/restore14 checks PASS; existing structure
  mutation/restore129 checks PASS locally. Installed Runner/config untouched.
  Future new-sequence split-role migrations still fail closed.
- Actual approved Direct strict Prisma5.22 cold/warm own-connection metadata PASS;
  actual SAME Pooler strict Prisma now PASS16:38UTC with explicit approved Supabase
  CA, cold/warm read-only and0 CRM table reads/persistent writes. Native/default
  trust caused P1001; verified chain uses the existing Supabase root. Public CA
  pinned/packaged in actual API/standalone artifacts. Pooler backend TLS=false
  while Enforcement OFF: approved synthetic Enforcement-on/recycle and deployed
  Sensitive URL/client inventory are still gates; no server/environment change.
- Actual Dashboard billing verified Free for organization btgxrccchaawdnkvzbpo,
  named reziflowcloud-netizen's, single CRM eojgsvgopngkmhhfdcbd/Nano/eu-west-1.
  Protected CRM hostname binding matches, not Kitchen CRM. Vercel Pro confirmed by
  owner; no new Vercel project/plan. Proposed same-org legalhub-mcp-private Micro:
  approximately35 USD/month total Supabase before tax/overages (25+10+10-10),
  hourly compute/proration; existing Nano is not automatically resized. Nothing
  purchased/created. [Exact verification and plan](docs/supabase-legalhub-verification-20261215.md).
- Worker guard now rejects column-only CRM/password, outbox identity UPDATE,
  sequence and schema DDL grants across the full public schema.11/11 PostgreSQL
  tests with added drift negatives PASS. Runner seals role OID; recreating a
  same-name/same-grants role invalidates old plans;14 profile checks PASS.

- Existing CRM RLS32/no-policy baseline is now modeled:31 exact runtime and7
  column-reader policies are review-only, with no grant widening/BYPASSRLS/RLS
  disabling. Pre-policy denial and post-policy real restricted CRM/bulk PASS.
  Runner optional crmPolicyProfile plus cleanupPolicyProfile accepts exactly41
  known policy definitions;11 extra actual restore/mutation checks PASS.
  Migration metadata remains inaccessible. No Production policies applied.

Feature and integrated final exact-head CI links are maintained on Draft33-37;
never treat earlier heads/accepted vendor receipts as approval to deploy new code.
Current owner decisions: explicit Pro/new Micro cost approval, private keys/backup/
retention, reviewed publication privacy contract, separate Production windows and
named pilot owner's explicit provider/data-sharing consent. No secrets needed.

## Historical production rollout notes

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

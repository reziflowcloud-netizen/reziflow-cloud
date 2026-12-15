# Project State

## Current release and development — 2026-12-15

Production main remains `3bfbb18f0af614d6849667308f046679eb95000e` (released PR32).
No Production changes, PR merges, deployment, migrations, APPLY/PREFLIGHT,
role/grant changes, Vercel environment changes, SSL Enforcement or Runner changes
in this cycle. PR30 remains unreleased; all other backlog is preserved.

- **Real synthetic vendor acceptance PASS:** actual ChatGPT/A returned10 leads;
  Claude/B returned5, both ran analytics_catalog and analytics_summary. Server
  Journal receipts15/16 (A),18/20 (B),22 (A after B revocation) correlate actual
  browser tool cards, fresh grants and timestamps. Real CRM password login,
  independent offline grants, isolation and both revocations PASS. No live SDK
  probe substituted for vendor testing. All six session grants revoked, both
  artificial organizations OFF; operator Stop13:27:15.404UTC, supervisor network
  shutdown13:27:20.649UTC, owned synthetic PostgreSQL stopped, public health530.
  No active endpoint or manual vendor action remains. [Report](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/5517b1b435dbd9db8aef20ca568ebd48434cf93a/docs/mcp-completion-20261215.md) /
  [sanitized server evidence](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/5517b1b435dbd9db8aef20ca568ebd48434cf93a/docs/evidence/mcp-vendor-15242bee.json).
- **[Draft34](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/34):**
  HEAD999fb4ed78d738ce9bd9ffcaef18f802395a3f19; CI49509591940 /49509592486 PASS.
  Application unchanged from9b21bdf,
  real PostgreSQL quota regression now handles database-minute rollover correctly.
  Immutable v2, k=5 and suppression remain. [Refresh design](docs/analytics-refresh-proposal-20261215.md)
  is review-only: monthly immutable publication, complete prior-disclosure ledger,
  joint longitudinal guards; small-org freshness remains limited. Not activated.
- **[Dependent Draft35](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/35):**
  HEAD5517b1b435dbd9db8aef20ca568ebd48434cf93a, based on current34. Consent Forbidden fixed through same-origin
  Referrer-Policy, exact callback CSP/provider auto-form hashes, and explicitly
  consented offline grants that survive A/B account switching. Origin:null still
  forbidden; tenant/current-role checks unchanged. Code f6b3988 CI49549569550
  PASS18/18, native Chromium A→B→A regression, TypeScript and disabled build.
  Final documentation-head CI is recorded on Draft35. Existing Next14.2.35
  Production advisories remain; no Next network server was exposed by the trial.
- **[Independent Draft36](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/36):**
  HEADcfec0eb2c1b639d289e9964e35c69fc459936bff from released main. Atomic Client,
  Case and Organization deletion; encrypted durable post-commit file cleanup.
  Actual restricted PostgreSQL LOGIN tests9/9 locally; exact-head CI49510828953 and release
  gates49510828941 tracked on the PR. One Draft-only outbox migration, key/ACL/RLS/worker review
  required before release. Grants/history policy unchanged; protected refusals
  are atomic, not silently granted. No Production migration or storage action.
- **[SSL readiness](docs/ssl-cutover-readiness-20261215.md):** actual Prisma5.22
  synthetic CA/wrong-CA/hostname controls PASS. Approved Direct/Pooler pre-auth
  TLS1.3 hostname/CA handshakes PASS without credentials or DB SQL. Enforcement
  read-only check OFF. Deployed Vercel Sensitive URL parameters, packaged trust,
  pooler backend leg and complete client inventory remain unverified; NO-GO.
- **[Roles/Runner proposal](docs/maintenance-role-compatibility-proposal-20261215.md):**
  fixed conservative52-table matrix preserved. Atomicity fixed in Draft36;
  explicit history DELETE and new outbox rights still block role cutover.
  Separate versioned owner/runtime Runner design retains every guard; not applied.
- **Historical audit CLOSED/PASS:** previous1379 Leads /330 Clients /329 Cases;
  checked cross-tenant/dangling links0. No repeated audit or repair of the two
  same-tenant assignment differences in this cycle.
- **Decision A only:** own ChatGPT/Claude → MCP → Analytics. No AI chat/analyst UI,
  API-key settings, model calls, Production MCP or real-data provider transfer.
- **[Unified report and concrete blockers](docs/development-report-20261215.md).**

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

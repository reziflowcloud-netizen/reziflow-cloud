# Security readiness — 2026-12-14

Current Production-readiness work supersedes previous pending/hosting/role claims:
[unified readiness and exact release/rollback order](production-readiness-20261215.md).
Earlier sections below retain evidence from their original cycle; no historical
Production audit, accepted vendor trial or Production change was repeated.


**2026-12-15 update:** this report preserves the previous cycle's evidence.
See [current unified report](development-report-20261215.md) and
[SSL plan](ssl-cutover-readiness-20261215.md). Historical dangling/cross-tenant
audit is CLOSED/PASS (1379/330/329); it was not repeated. Client atomicity is fixed
in separate Draft36, also covering Case/Organization and durable post-commit file
cleanup; protected history refusal/outbox ACL and Runner compatibility remain
role-cutover gates. No Production action was performed in this follow-up.

Released main: `3bfbb18f0af614d6849667308f046679eb95000e` (approved PR32).
The only Production database operation in this cycle was the explicitly
authorized, aggregate-only historical audit after the owner confirmed manual
WARP connection. No enforcement, roles/grants, credentials, endpoint, Vercel
environment, Maintenance Runner, Production migration, PREFLIGHT/APPLY or
automatic rollback was changed/executed. PR30 remains unreleased.

## Actual Prisma TLS evidence

Released runtime is Node24.x, Prisma5.22.0 Rust engine, Next14.2.35. Product
Prisma constructor uses DATABASE_URL; successful encryption/build alone does
not establish CA or hostname validation. Actual Production URL/trust material
was not exported or changed. Synthetic tests use the locked Prisma5.22 client,
local PostgreSQL18.6 on Windows, and PostgreSQL17.12/Node24 on Linux CI.

`tests/setup-tls-fixtures.mjs` generates an isolated two-day CA, wrong CA and a
server certificate with localhost SAN. `tests/prisma-tls-qa.mjs` exercises the
real Rust connector with sslmode=require, sslaccept=strict and explicit sslcert.

| Synthetic control | Result |
| --- | --- |
| Correct CA + localhost SAN | Connect/query succeeds; pg_stat_ssl reports TLS |
| Wrong CA | P1011, connection refused |
| IP127.0.0.1 against localhost-only SAN | P1011, hostname mismatch refused |
| TLS required against a plaintext-only server | Connection refused, no downgrade |
| Cold disconnect/reconnect, warm pooled calls, transaction and six concurrent reads | PASS |
| accept_invalid_certs with wrong CA/IP | Connects encrypted; demonstrates why this setting cannot prove identity |

The permissive control is synthetic only. No Production trust exception or
non-TLS probe was made. Linux CI run49398411894 passed; latest exact-head
evidence is linked in the consolidated report. These tests establish engine
behavior, not compatibility of undisclosed Production URLs or pooler topology.
See [Prisma connector options](https://www.prisma.io/docs/orm/v6/overview/databases/postgresql).
libpq verify-full/sslrootcert and Prisma Rust options are different interfaces;
do not copy flags between them or assume newer driver-adapter behavior.

## Existing-client compatibility and safe enforcement order

| Client/path | Evidence and remaining gate |
| --- | --- |
| Vercel Node24 / Prisma5.22 | Synthetic engine controls pass. Still verify protected deployed URL, exact Linux/OpenSSL target, packaged CA path, strict options and cold/warm requests in an approved non-Production equivalent. |
| Actual configured Transaction/Session Pooler | Inventory the existing approved host/port/mode. Test strict client→pooler trust, pooler→DB TLS, pooling/prepared statements, connection_limit and reconnect; do not infer mode from another profile. |
| Approved Direct operator/libpq | Authorized audit succeeded with existing CA/verify-full and TLS/read-only identity preconditions. No profile substitution. |
| Notification workers/scheduler | DB work runs through CRM Prisma; synthetic notification handlers and limited-role bulk pass. Actual scheduler path after pool recycling still needs approved staging evidence. No Production schedule was manually invoked or changed. |
| Maintenance Runner | Existing protected Direct profile and guard remain unchanged. Current identity check expects the old application role; role cutover would deliberately STOP until a separately reviewed Runner compatibility change exists. |
| CI migration, import/export, backup/reporting/local clients | Owner must complete a private inventory of approved endpoint, driver/trust/version, reconnect and credential custody. Administrative clients remain separate from runtime. |

Concrete future sequence, requiring a separately approved change window:

1. Complete the private client inventory above and establish strict TLS proofs
   for each client on its existing approved topology. Keep secrets in the
   protected store; record only hashes/versions/statuses. Stop if any client is unknown.
2. Prepare reviewable trust packaging/URL changes and exact rollback identifiers
   for each affected client. Fix/test clients before database enforcement.
   Deployment or Vercel-environment changes are not authorized by this report.
3. In an approved window, obtain one bounded aggregate active-client TLS coverage
   check, then confirm normal login/list/write/notification latency and errors.
   A backend pg_stat_ssl row alone does not prove client→pooler certificate checks.
4. Only after explicit approval enable SSL Enforcement. Expect shared-pooler
   reconnects; watch errors, reconnect latency, transaction retry behavior and
   scheduled work. Keep role cutover in a separate window to attribute failures.
5. On breach stop the rollout and involve the authorized operator. No automatic
   rollback; restoring client configuration or reverting enforcement needs its
   own authority and may cause further reconnects.

Enforcement is **not ready to enable**: synthetic controls pass, actual client/
pooler compatibility inventory is incomplete. See
[Supabase pooler TLS explanation](https://supabase.com/kb/troubleshooting/pg_stat_ssl-shows-ssl-false-when-connecting-via-the-connection-pooler-59edc3).

## Historical aggregate audit — PASS, one authorized attempt

Owner explicitly confirmed: “Да, WARP подключён мной для этого аудита”. WARP
was already Connected/healthy; it was not operated by the agent. Approved-host
DNS and bounded TCP5432 prechecks passed. Exactly one read-only audit attempt
then used the unchanged protected Direct endpoint, credentials and CA with
verify-full, connect5s/statement10s/lock1s/process22s bounds. Expected database,
role, TLS and read-only state were checked before the aggregate query.

| Aggregate category | Lead | Client | Case |
| --- | ---: | ---: | ---: |
| Total | 1379 | 330 | 329 |
| Missing assigned User owner | 518 | 295 | 278 |
| Dangling assigned User | 0 | 0 | 0 |
| Assigned User belongs to another organization | 0 | 0 | 0 |
| Missing Employee | 522 | N/A | 258 |
| Dangling Employee | 0 | N/A | 0 |
| Employee belongs to another organization | 0 | N/A | 0 |
| Inactive Employee | 0 | N/A | 0 |
| Employee has no User link | 7 | N/A | 21 |
| Employee User link dangling / foreign organization | 0 / 0 | N/A | 0 / 0 |
| Valid same-tenant Employee/User pair differs from assignedToId | 0 | N/A | 2 |

Only these unsegmented counts were returned: no IDs, tenant breakdown, names,
contact details or client rows. Categories overlap and are not additive. Missing
assignments/links and the two valid same-tenant pair differences are consistency
categories, not automatic security violations. User has no active flag; no
inactive-User finding was invented. No historical fixes, backup or extra attempt.
Earlier DNS-failed attempts belong to earlier authorizations; this successful
cycle supersedes their UNKNOWN result. Further Production audit needs new scope.

## Restricted-role evidence and final candidate matrix

The exact conservative matrix is versioned in
[`tests/fixtures/runtime-role-profile.json`](../tests/fixtures/runtime-role-profile.json)
and [runtime-grant-matrix.md](runtime-grant-matrix.md). The harness now rejects
an unreviewed new table rather than automatically granting it privileges.

| Role | Candidate rights / exclusions |
| --- | --- |
| Migration/owner | Controlled ownership/DDL/migrations; no browser/runtime exposure |
| CRM runtime | CONNECT intended DB; USAGE public and required sequences; explicit CRUD on49 listed tables; direct SELECT/INSERT only on LeadContactHistory, StatusHistory, CommentRevision. No DDL, migration metadata, TRUNCATE, ownership, admin membership, SET ROLE elevation, superuser/CREATEDB/CREATEROLE/replication/BYPASSRLS. |
| Analytics CRM reader | SELECT only on necessary User membership/session/org fields and eligible Lead/Client/Case/Service/Task metric columns. No password/contact/document/message/financial selection, no CRM mutation. Separate login required before hosted use. |
| Private Analytics ledger | Release SELECT/INSERT, Quota SELECT/INSERT/UPDATE. Never UPDATE/DELETE/TRUNCATE released payloads; controlled retention must not permit recomputation. |
| Private MCP runtime | Explicit artifact/connection/flag/quota lifecycle rights; Journal INSERT, sequence USAGE. No CRM DML or DDL; separate private database, encryption key and operator-controlled retention. |
| Maintenance Runner/operator | Distinct protected admin profile; existing guards remain mandatory. No bypass or silent applicationRole edit. |

Synthetic restricted-role harness proves an actual non-superuser LOGIN with
all elevation flags false and SQLSTATE42501 denials. Tests cover User/Employee
sequence-backed inserts/RETURNING, parameterized raw SQL/FOR UPDATE, history
INSERT/read, main Lead/Client/Case/Task list handlers, Client/Task creation,
notification list/read, current-tenant checks and actual Lead/Case bulk routes.
Full nested suite:7/7, including1000-of12000 updates, snapshots, exclusion,
rollback/refusal, concurrent confirmation, history/notification counts. Outer
matrix suite:3/3 locally. Fixtures are synthetic; external push delivery and
authenticated request context are replaced, actual handlers/services/SQL run.
This is not a full browser/scheduler/import/export certification.

Two concrete cutover blockers remain:

- The existing Client DELETE handler explicitly deletes StatusHistory, and
  Organization DELETE deletes protected history. Direct SI-only grants refuse
  those calls. A real route regression confirms Client DELETE returns500 after
  a synthetic Payment was already deleted, with Case/history still present.
  The existing handler is not atomic. Do not deploy this role profile or widen
  history grants as a workaround; separately review transactional deletion and
  retention policy. No application fix is included in this preparation task.
- Maintenance Runner's role-identity guard expects the previous protected
  profile. A switch would fail closed. Runner modification was prohibited and
  was not made. A separate reviewed compatibility release is required first.

SI-only is direct-table protection, not tamper-proof retention: authorized
parent deletion/FK cascades may remove history. RLS/tenant predicates remain
necessary; this role is not database row isolation. PUBLIC/TEMP/default ACL and
managed schemas need actual deployment inventory. The conservative49-table
CRUD envelope favors compatibility and is not certified least privilege.

Future cutover order: resolve deletion/retention and Runner blockers; complete
auth/reset/import/export/scheduler/sequence-admin coverage; inventory owners and
PUBLIC/default privileges; review exact GRANT SQL and protected identities;
provision/test only in an authorized staging window; separately approve runtime
credential/deployment rotation; observe reconnects/read/write/background work;
retain prior protected configuration for operator-controlled recovery. Never
run runtime Prisma migrations or auto-escalate on a permission error.

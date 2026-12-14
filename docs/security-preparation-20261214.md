# Security preparation — 2026-12-14

Production planning/read-only scope only. No Production Supabase setting, roles, grants, credentials, Vercel environment, Stripe/Meta/RAM/SL configuration or Maintenance Runner source was changed. No Production migration, PREFLIGHT/APPLY, backup, repair or deletion. A temporary restricted role was created, tested and removed only in disposable loopback `role_qa`.

## Release follow-up: concrete SSL readiness

Approved notification release: main `1f0582d68b26b79753fcd56450b341fb36361889`,
Vercel `dpl_DCSJhJSQpfJkRYn7eqhy2SjsZrbT` READY. Actual project configuration
reports Node **24.x**; the released lockfile/build uses Prisma **5.22.0**, Rust
query engine and Next.js 14.2.35. The runtime Prisma constructor in
`src/lib/prisma.ts` supplies no explicit TLS options, so its protected
DATABASE_URL and packaged trust material are decisive. Those sensitive runtime
values were not exported/decrypted in this task. There is no claim of verified
runtime certificate checking based on a successful build or encrypted traffic.

| Client / path | Required proof before enforcement | Present status |
| --- | --- | --- |
| Vercel Node24 / Prisma5.22 Linux runtime | Exact deployed engine/OpenSSL target; protected URL transport mode; packaged CA path relative to Prisma schema; valid cert succeeds, wrong CA/hostname and TLS-unavailable fail; cold/warm requests, transactions, reconnect under configured connection_limit | Versions/config source verified; protected TLS options and actual cert behavior unverified |
| Runtime Transaction Pooler if configured | Confirm existing approved hostname/6543/session mode without changing it; driver-specific pooling flags/prepared-statement behavior; two TLS legs; pooling/retry/reconnect test with same Prisma engine | Actual mode must be inventoried; not inferred from region or another profile |
| Approved Direct operator profile | Existing host/CA, libpq verify-full; DNS/TCP availability; exact role/database identity and aggregate pg_stat_ssl for its backend if separately authorized | CA present; latest psql attempt failed before SQL |
| Previously approved Session Pooler profiles, if any | Inventory rather than invent URL; distinguish client TLS from pooler→DB TLS; CA/hostname failures; fresh connection after toggle | No fallback or profile substitution performed |
| Notification scheduler/QStash/manual scheduler | HTTP→CRM path remains HTTPS; DB work occurs in Prisma runtime. Run bounded scheduled-candidate smoke in synthetic environment, including pool recycle | No scheduler settings or Production job manually changed |
| Local tools, CI migration clients, reporting/backup consumers | Explicit owner and approved endpoint; client-specific strict CA/hostname configuration; permissions and reconnect; no secret values in evidence | Inventory/compatibility work remains before Production switch |

Driver configuration candidates must be tested with **5.22**, not copied from
newer driver-adapter examples. Prisma's Rust-connector documentation describes
`sslmode=require`, `sslaccept=strict` and `sslcert` certificate paths; libpq's
`sslmode=verify-full`/`sslrootcert` are not interchangeable Prisma settings.
The synthetic acceptance harness must exercise the actual Linux Prisma engine
with a valid local certificate and negative wrong-host/wrong-CA/no-TLS controls,
then the approved Pooler topology. Plaintext local role/analytics tests below
do not certify TLS. See [Prisma connector SSL options](https://www.prisma.io/docs/orm/v6/overview/databases/postgresql).

Before a future switch: record a private redacted client matrix, actual target
and trust chain, capture safe connection/reconnect baseline, and prepare a
reviewable environment/package change with rollback identifiers. Any runtime
environment/deployment change, Production TLS probe beyond this audit, setting
toggle or rollback needs separate permission. **Enforcement is not ready to
enable yet.** The current task authorizes a plan, not those actions.

Supabase documents both pooler legs and reconnect impact. A pooler's backend
`pg_stat_ssl` row alone cannot prove client→pooler certificate validation;
check both separately. [Pooler TLS explanation](https://supabase.com/kb/troubleshooting/pg_stat_ssl-shows-ssl-false-when-connecting-via-the-connection-pooler-59edc3).

## Historical audit: one newly authorized attempt

On 2026-12-14, local `Resolve-DnsName` returned A/AAAA data for the configured
Direct hostname. CloudflareWARP service is Running; `warp-cli status` reports
**Disconnected — Manual Disconnection**. No connect/disconnect, DNS, endpoint,
routing or TLS configuration action was performed.

One new psql attempt used the same protected Direct profile and CA, verify-full,
5s connect, 10s statement, 1s lock and 22s process limits, read-only transaction
and aggregate-only SQL. libpq returned DNS_UNAVAILABLE / exit2 **before a DB
session or SQL**. The different DNS results are an unresolved client/resolver
availability issue, not permission to pin an address or bypass verification.
No second attempt was made. All Lead/Client/Case audit counts remain UNKNOWN.
No rows, personal data or client IDs were retrieved. A further attempt requires
new authorization; WARP/network changes remain prohibited by the current task.

## Concrete candidate role matrix and synthetic evidence

The guarded `tests/restricted-role-qa.mjs` accepts only loopback, a non-default
port and database `/role_qa`. It creates a unique temporary login with no
superuser/createdb/createrole/replication/bypassrls/inheritance, then removes it.
No Production credentials are read and no Production role command can be
reached from this test's accepted input.

| Capability/object | Candidate runtime grant | Proof/limitation |
| --- | --- | --- |
| role_qa DB / public schema | CONNECT / USAGE | Real non-owner connection; no schema/object ownership |
| LeadContactHistory, StatusHistory, CommentRevision | SELECT, INSERT | History insert succeeds; explicit UPDATE denied 42501. Cascading parent deletion does not require granting runtime history rewrite. |
| Remaining 49 current application tables | SELECT, INSERT, UPDATE, DELETE | Concrete conservative capability envelope for CRUD/config/auth/notifications/integrations; not a claim that every operation is minimally necessary for every table. Reduce using endpoint inventory before release. |
| public sequences | USAGE only | Employee/User autoincrement INSERT + RETURNING succeeds; no setval/ownership/migration privilege |
| _prisma_migrations | None | SELECT denied 42501; schema changes remain controlled maintenance capability |
| DDL/administration | None | CREATE TABLE/SCHEMA/ROLE, ALTER TABLE, TRUNCATE, SET ROLE to owner denied 42501 |
| Future objects | None by default | A freshly owner-created table remains unreadable; future default privileges require explicit review |
| Analytics CRM reader (future) | Only SELECT on Organization/User authorization fields and metric input columns of Lead/Client/Case/Service/Task | Separate from broad CRUD runtime; tests prove READ ONLY CRM transactions, but Production grants are not provisioned |
| Analytics private ledger (future separate DB) | Release SELECT/INSERT; Quota SELECT/INSERT/UPDATE | No release UPDATE/DELETE/TRUNCATE or CRM access. Separate controlled quota-retention role. |

The 52 application tables in the tested schema are enumerated from actual
`public` tables excluding `_prisma_migrations`; the candidate is intentionally
not applied to Supabase-managed schemas. Local PostgreSQL18.6 result:
**ROLE_MATRIX_PASS application_tables=52**, zero failed/skipped. Mandatory
`restricted-role-qa.yml` repeats it on disposable PostgreSQL17.12. Real tests
include scoped CRUD, row-lock transaction, sequence allocation and history
atomicity. They also show that role separation alone does **not** isolate tenant
rows: existing API predicates remain mandatory. No RLS claim is made.

Before Production approval: complete table/column/operation inventory for dynamic
Prisma paths, reset tokens, scheduler/outbox, routing locks and organization
deletion; run broader current route regressions using this login, review PUBLIC
and default ACLs, schema exposure, functions/triggers and pool recycling. DB-wide
TEMP/CONNECT defaults and managed-role memberships need separate inspection;
the test does not certify their lockdown. Maintenance Runner assumptions about
matching migration/application role and sequence ACLs remain a release dependency
for a later separately reviewed change. Do not edit the Runner or widen runtime
privileges to bypass it.

## SSL Enforcement: observed OFF

Authenticated Supabase Dashboard → the project whose Direct host matches the existing protected LegalHub maintenance configuration → Database → Settings → SSL configuration. **“Enforce SSL on incoming connections” has aria-checked=false** on 2026-12-14. No toggle/Save action was used. This is an observed setting, not an inference from a successful TLS connection.

The connected Supabase MCP account exposes only Kitchen CRM, which is not the approved LegalHub target. Its database tools were not used for LegalHub SQL. The browser organization selector exposed the correct project; the selected project reference was compared locally with the protected configuration and matched. Do not publish private connection details or use the other project's credentials/settings.

[Supabase SSL documentation](https://supabase.com/docs/guides/platform/ssl-enforcement), verified on this date, states that enforcement disconnects direct non-TLS connections and that toggling enforcement closes shared-pooler connections, requiring reconnect. HTTP APIs already use TLS. Verify-full validates both CA and hostname; enforcement alone does not prove a client verifies certificates.

Safe future switching plan:

1. Inventory CRM runtime Prisma connections, direct migration/operator paths, schedulers/workers and pooler clients from protected configuration, without publishing values. Current local maintenance profile uses applicationRole=postgres; its Direct URL has no explicit TLS parameter, while the profile provides a CA. Neither fact proves deployed Prisma TLS behavior. Vercel secrets were not retrieved/changed, so runtime compatibility is unverified.
2. In an isolated environment, verify CA/hostname validation for every client version and connection mode, connection renewal/pooling, timeouts, transactions, scheduled jobs and safe retries. No non-TLS Production probe. Establish which settings Prisma actually honors; do not assume libpq flags configure Prisma's engine. No sslaccept=accept_invalid_certs or transport downgrade.
3. Prepare concrete reviewed runtime configuration and separately authorized change window, rollback and monitors. Fix clients before enforcement. Keep application release and database security-setting change separately observable. Switching is not authorized by this report.
4. During an authorized window, inspect active-client TLS coverage using a bounded read-only aggregate and confirm healthy runtime traffic. Toggle only after approval. Anticipate shared-pooler disconnects; monitor error/reconnect rate, latency, transaction retry behavior, login, lists, writes and scheduled tasks. Stop if required clients have not proved TLS compatibility.
5. Rollback first restores compatible client configuration. Reverting the setting would itself reconnect shared-pooler clients and needs explicit operator authority; it must not be done automatically. Retain the prior configuration in the protected store.

## Historical assignment audit: BLOCKED before SQL

One bounded connection attempt used only the existing protected Production Direct configuration and configured CA: verify-full, 5-second connect timeout, read-only default, 10-second statement limit, 1-second lock timeout and 22-second process limit. No alternate host, DNS pin, certificate exception, pooler fallback or credential was introduced. The configured host failed DNS resolution (`DNS_UNAVAILABLE`, psql exit 2). No database session or audit query was established.

Therefore counts are **not available**, not zero, for every requested entity/category:

| Category | Lead | Client | Case |
| --- | --- | --- | --- |
| Total records / missing User owner / dangling User owner | Unknown | Unknown | Unknown |
| assignedToId points to another organization | Unknown | Unknown | Unknown |
| employeeId missing / dangling / foreign organization / inactive | Unknown | Not a field | Unknown |
| Assigned Employee has missing User link / dangling User link / cross-tenant User link | Unknown | Not a field | Unknown |
| Valid same-tenant Employee/User pair differs from assignedToId | Unknown | Not a field | Unknown |

Prepared query design: one repeatable-read read-only transaction, first checking expected role/database/TLS/read-only state, then a single aggregate UNION ALL for Lead, Client and Case with LEFT JOINs to User/Employee. No record IDs, names, email, phone, client identity or per-tenant breakdown in output. Only counts, with inactive and unassigned categories separate. User has no active flag; do not invent inactive-User findings. A same-tenant pair difference is a consistency review category, not automatically a security violation: access ownership and visible business responsibility can intentionally differ. Categories overlap and are not additive. NULL organization boundaries use IS DISTINCT FROM for cross-link checks.

A further audit attempt requires new permission after the approved Direct endpoint is reachable or a separately verified/approved secure connection profile is available. Preserve timeouts, repeatable-read/read-only, aggregate-only output and no-repair scope. No new Production backup for this audit. Historical RESTORED_DATA_MISMATCH remains a separate deferred task.

## Separate PostgreSQL administration from application access

Observed local protected profile names `postgres` as applicationRole. This is evidence about that profile, not an inspection of the current Vercel runtime role. Prepare a role/ownership inventory before choosing exact grants; do not silently change the Maintenance Runner's role assumptions.

Target capability split (names illustrative, no DDL executed):

| Role | Intended capability |
| --- | --- |
| Migration/owner role | Own approved application objects, controlled DDL/migrations, restricted operator availability. No browser/runtime exposure. |
| CRM runtime login | CONNECT to intended DB, USAGE on approved schema, explicit necessary DML/table and sequence permissions. No superuser, BYPASSRLS, CREATEROLE, CREATEDB, replication, schema/object ownership, unrestricted DDL, admin-role membership or SET ROLE escalation. |
| Analytics runtime | Future separate aggregate read capability only; no CRM mutation, credentials, documents or unrestricted public schema access. v1 may use narrowly owned server metric queries with a dedicated credential; read-only transactions are defense in depth, not a substitute for grants. |
| Aggregate publisher (optional future) | If aggregate-only storage is needed, private worker computes sanitized, tenant-labelled snapshots into a private schema. Analytics reader sees only those snapshots. Do not claim a security_invoker view can hide raw-table permissions while requiring them for execution. |

Preparation and future acceptance sequence:

1. Read-only inventory of object owners, schema/default ACLs, PUBLIC grants, functions/triggers and SECURITY DEFINER search_path, sequences, RLS/BYPASSRLS, connection roles/modes, extensions and schema exposure. Do not blanket-revoke shared Supabase roles or break managed schemas.
2. Derive a grant matrix from actual Prisma queries and schema. Cover transactions, row locks, createMany/upsert, sequence allocation, notifications, auth/session/password-reset, scoped bulk and scheduled jobs. Restrict default privileges for the actual future object-creating role. Do not give the app migration permissions just to satisfy a build.
3. Validate against disposable database with all existing migrations. Test normal operations, denied DDL/admin/schema access, sequence behavior, new-object grants, triggers, RLS and rollback. CRM uses custom JWT auth: auth.uid() cannot be assumed to scope direct Prisma sessions. If adding RLS later, set tenant context transaction-locally and prove pool reuse cannot leak context; current application predicates remain mandatory.
4. Inventory and independently review existing operational workflows that expect shared app/migration ownership, including Maintenance Runner assumptions about sequences. Do not modify the Runner in this task. Role separation can require a separate reviewed operational change before rollout.
5. Prepare least-privilege credentials in the protected store and concrete environment change/rollback instructions for a later authorized release. Future cutover should be staged with connection recycling, existing-session drain, exact-head synthetic CI, runtime smoke and monitoring. Keep temporary rollback capability controlled; revoke old runtime access only after confirmed cutover and a reviewed recovery path.

No Production roles, users, passwords, grants, ownership, database settings or environment variables were created/changed for this plan. Blockers are approved-target connectivity for the historical audit and unverified deployed-client/role inventory for the future switches; neither blocks the feature Draft PRs.

The [per-table source operation inventory](runtime-grant-matrix.md) lists all 52 current models, observed Prisma operations and candidate DML grants. Raw/nested/dynamic paths remain explicit review items; this is not executable Production GRANT SQL.

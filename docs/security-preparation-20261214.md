# Security preparation — 2026-12-14

Planning/read-only scope only. No Supabase setting, roles, grants, credentials, Vercel environment, Stripe/Meta/RAM/SL configuration or Maintenance Runner source was changed. No Production migration, PREFLIGHT/APPLY, backup, repair or deletion.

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

Resume only when the approved Direct endpoint is reachable or a separately verified/approved secure connection profile is available. Preserve timeouts, repeatable-read/read-only, aggregate-only output and no-repair scope. No new Production backup for this audit. Historical RESTORED_DATA_MISMATCH remains a separate deferred task.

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

No roles, users, passwords, grants, ownership, database settings or environment variables were created/changed for this plan. Blockers are approved-target connectivity for the historical audit and unverified deployed-client/role inventory for the future switches; neither blocks the feature Draft PRs.

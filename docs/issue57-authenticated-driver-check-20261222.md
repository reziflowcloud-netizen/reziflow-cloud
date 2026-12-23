# Issue57 actual installed Prisma and libpq checks

Current C1 review of the already sealed own-role flags found the LOCAL actor
ADMINISTRATIVE (create-role/create-DB/replication/bypass-RLS true, superuser
false), matching the prior approved LOCAL identity. This does not identify the
captured Vercel actor or establish least privilege. No query was repeated.
[Role evidence](evidence/issue57-c1-role-review-20261223.json) and
[single C1 decision](issue57-client-release-recovery-20261222.md) prohibit blind
replacement or use of this credential in synthetic Preview.

Bounded authenticated own-connection metadata verification completed at22:42Z
on2026-12-22. [Sanitized matrix](evidence/issue57-authenticated-drivers-20261222.json).
Installed source7e6ba826f01cb962a8f490ce48d4f278645a1d9e remained clean;
profile, environment and CA unchanged. No Production configuration/SSL/grant/
role/migration/PREFLIGHT/APPLY change, business records or Stripe requests.

## Actual driver results

| Installed client | Approved path | Own role/physical binding/read-only | Cold, warm and one controlled reconnect | Observed backend TLS |
| --- | --- | --- | --- | --- |
| libpq/psql18.6 | Direct5432 | PASS |3 metadata observations, reconnect1 PASS | true, TLSv1.3 |
| Prisma/client5.22.0 | Direct5432 | PASS |3 metadata observations, reconnect1 PASS | true, TLSv1.2 |
| libpq/psql18.6 | Existing Transaction6543 | PASS |3 metadata observations, reconnect1 PASS | false |
| Prisma/client5.22.0 | Existing Transaction6543 | PASS |3 metadata observations, reconnect1 PASS | false |

Observed CRM server version is17.6. This is distinct from the private MCP store's
earlier17.12 evidence. All12 metadata observations matched the previously sealed
CRM physical binding and approved role/session identity, with transaction_read_only
on. Expected values came from the protected earlier record, not from these query
responses. No raw target, role name, physical identifier or credential is published.

libpq used the installed isolated-environment wrapper, verify-full and the
unchanged approved CA. Each initial psql session made two reads inside the same
repeatable-read READ ONLY transaction, then ROLLBACK/close; one fresh process
performed the controlled reconnect/read. SQL arrived on stdin, password only in
the filtered child environment. No password argument, user startup file or raw
stderr logging. Own processes had12-second watchdogs; statements3seconds and
transaction-local lock_timeout1second. No persistent GUC or database setting.

Prisma loaded the installed generated client/native Windows engine with log:[].
Installed Get-PinnedPrismaUri supplied require/strict/sslcert; the harness added
connection_limit1 and5-second connect/socket/pool bounds, plus pgbouncer=true only
for the already approved6543 path. Those bounds are ephemeral probe controls,
not an installed formatter feature, profile edit or proposed CRM pool tuning.
Two read-only transactions used one client; disconnect/new client gave one
controlled reconnect per path. Pooler reconnect proves frontend/cluster continuity,
not allocation of a distinct PostgreSQL backend. The outer child was bounded60s.

The fixed SQL read only current database/user/session, own pg_stat_ssl, server
version, transaction_read_only, own role flags and catalog-derived physical
binding. No CRM table, migration ledger, cross-client activity, historical audit,
reader activation or privilege change. Role/trust mismatch would stop that path;
no alternate endpoint or grants. Raw technical identity and inactive candidate
bytes are DPAPI-sealed in the protected operator store, never in Git/logs.

## What this closes and what remains

Actual installed-driver own-metadata compatibility, strict client trust and one
reconnect per driver/path: PASS. This is not a full live Runner preflight,
backup/restore, migration or general endpoint authorization. Accepted isolated
restore/Runner and negative CA/hostname tests remain separate; not rerun here.

For Pooler, successful strict frontend TLS and backend TLS=false are separate
facts. Do not mark the backend PASS or toggle Enforcement to improve this report.
The separately approved E1 window must reconnect and prove backend true after
client readiness. No role/endpoint/SSL fallback is proposed.

The [protected candidate decision](evidence/issue57-crm-client-candidate-20261222.json)
is now prepared for the existing local application input. It proposes DATABASE_URL
only, strict Prisma settings and pgbouncer=true; Vercel DIRECT_URL stays untouched.
No diagnostic connection-limit/timeouts are promoted. Existing role/host/password/
database and unrelated parameters are preserved relative to that LOCAL input.
This does not establish equality to the unreadable current Vercel Secret or its
actor. A private replacement decision and actual CRM CA/runtime attestation are
still required. The exact secret-bearing packet and immutable recovery target
remain encrypted locally; no configuration installed.

[C1/E1 decision and recovery](issue57-client-release-recovery-20261222.md) records
the exact candidate source, public parameters, remaining facts and distinct
pre-/post-Enforcement recovery. SSL remains NO-GO pending those gates and external
client closure. Installation and this bounded verification need no repeat.

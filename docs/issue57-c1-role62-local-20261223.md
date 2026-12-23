# Issue57 #62 least-privilege alternative — local capability PASS, switch NO-GO

Coordinator7989027213 requested isolated tests, not a Production role cutover.
[Sanitized result](evidence/issue57-c1-role62-local-20261223.json): **17 focused
checks PASS** on a newly owned loopback PostgreSQL18.6 cluster, actual generated
Prisma5.22 and released source `672f3cb2301c27ab1a4963cf912dd6378a14a4a0`.
Every owned cluster used during fixture-harness development was stopped. No real
provider, database, record, secret, installed Runner/profile or paid service was
used or changed. No Preview, installed-driver, historical audit or Stripe rerun.

## What was actually exercised

The harness imports the actual #62 route/service TypeScript and injects its real
restricted Prisma login. Only authenticated request context and external delivery/
cleanup effects are stubbed. It is not a new HTTP, password, browser, TLS or vendor
trial. All fixture content is artificial. PostgreSQL authentication is trust on
127.0.0.1 in the disposable cluster only; remote hosts/default5432 are refused.

Pinned package/lock/schema and generated-client identity are checked. The actual
source inputs src/prisma/certs/package/lock/Next config must match #62. Dependency
reuse requires matching normalized checkout bytes and client5.22. No install or
download occurs. Fifty-five released migrations initialize the fresh fixture;
no build or application startup migrates a database.

The unchanged conservative reviewed role profile gives49 model tables CRUD,
three history tables SELECT/INSERT only and sequence USAGE. No schema/database
CREATE/TEMP, TRUNCATE, migration-ledger access, owner membership, administrative
flags or ownership. This tests separation from an administrative actor, not a
claim that49-table CRUD is the minimum possible column-by-column privilege set.

The existing32-table enabled/no-policy baseline is reproduced from its historical
fixture, not reread from Production. Before the reviewed exact-role policy,
ordinary organization INSERT is refused by RLS. The unchanged31 exact-current-user
runtime policies are then simulated locally. No RLS disabling or BYPASSRLS is
used. Shared runtime-role RLS is not organization isolation; application predicates
remain mandatory and the actual foreign-tenant refusals are tested.

| Capability / refusal | Actual local result |
| --- | --- |
| Normal Lead/Client/Case/Task/Notification handlers | Reads and Task/Notification writes PASS under restricted role; sequence nextval succeeds |
| #62 filtered bulk CaseStatus | Positive translated-status resolution PASS; actual query WHERE organizationId and synthetic binding inspected only in memory |
| Foreign Case bulk selection | 409; foreign assignment unchanged |
| Remove existing CaseStatus SELECT temporarily | Filtered bulk500 with assignment/version unchanged; original grant restored, no broader grant added |
| API tenant/admin/archive rules | Foreign Client/Case404, employee Client DELETE403, active Case DELETE409; records retained |
| Raw administration/history/ledger/SET ROLE | Refused; protected history UPDATE/DELETE remains unavailable |
| Normal archived fileless Case DELETE |200; existing FK cascade removes its history without a direct history DELETE grant |

## Confirmed blockers — do not widen grants

1. Released Client DELETE is not atomic. With the conservative protected-history
   profile, the actual handler returns500 at explicit StatusHistory DELETE after
   Payment, Comment and cascaded CommentRevision rows were already removed.
   Client, Case and StatusHistory survive. This is a reproduced unsafe partial
   outcome, not a role-switch PASS. Granting history DELETE is not the fix.
2. Released Organization DELETE requires direct protected-history deletion. Its
   database transaction rolls back on500 and preserves every tested child,
   including CaseDocument. A synthetic external cleanup stub was called exactly
   once BEFORE that transaction; rollback cannot restore an external file.
3. Released Client and Case paths likewise call cleanup before a later database
   refusal. An injected late Case DELETE failure retained all database rows but
   the synthetic cleanup stub had already run. No real file/provider was touched.

The existing separate atomic deletion/outbox candidate remains the correct
review boundary for these fixes. This batch does not port it silently into #62,
change deletion/history policy or grant around a failure. The role switch is
**NO-GO** until the separately reviewed compatible atomic implementation and its
outbox/worker/storage/role dependencies are ready for a concrete approval.

## Separate Draft36 outbox capability fixture

Released #62 has no DocumentCleanupJob. Only after its checks, the harness applies
the exact outbox migration and exact owner grant procedure from frozen Draft36
source `60eeb54fdc4c9675bcc3eec3f85b047896688d35` to this disposable database.
The receipt pins fixture blobs and actual test-file hashes. It is not a Production
migration, installed role procedure or an integrated atomic-handler test.

Managed-role default privileges are simulated; the migration revokes their access
and enables+forces outbox RLS. Before the explicit local profile, web enqueue and
read are refused. With that unchanged profile:

- Web has INSERT only; same-transaction organization context and initial pending
  state are required. Foreign/missing context, invalid initial state and INSERT
  RETURNING are refused; SELECT/UPDATE/DELETE/TRUNCATE stay unavailable.
- A distinct worker can SELECT and UPDATE only payload/state/lease/retry columns.
  CRM/history/ledger access, INSERT/DELETE, organization-key movement, Employee
  sequence use and schema CREATE are refused.

This confirms the proposed SQL capability boundary. It does not re-execute the
accepted worker encryption, storage-marker, durable retry or real-storage tests,
and does not claim that a suitable Production worker host/storage is selected.
Those existing candidate proofs and deployment gates keep their original scope.

## Bounded current-process query proposal tested locally

An actual read-only transaction on the restricted client accepts LOCAL3s statement
and1s lock bounds, current database/current_user/session_user, own pg_roles flags,
own pg_stat_ssl row and counts of its memberships/admin-option, owned relations,
schemas and functions. Identity names never leave the private comparison; public
output contains only booleans/counts. All administrative flags absent, all counts0.

The installed Runner's cluster-identity query also uses pg_control_system(). The
new local role already had EXECUTE and its actual call succeeded WITHOUT an extra
grant. This is an observed18.6 fixture fact, not a claim about the deployed CRM
actor or remote capability. The bounded current-process proposal still requires
its own explicit read-only authorization; no live query was made here.

## Maintenance Runner compatibility decision

Retain installed `7e6ba826f01cb962a8f490ce48d4f278645a1d9e`, protected profile and
local launcher unchanged. Its reviewed scripts are byte-equivalent to the current
operator source. Reuse accepted Runner10/10 CI; do not reinstall or rerun drivers.
Preserve strict identity/target/TLS, lock, backup, restore, source/ledger/drift,
sealed-plan freshness/consumption and sequence guards. No fallback or SET ROLE.

Four identities remain distinct: administrative migration/owner for the authorized
Runner DDL context; limited CRM web actor for its capabilities; isolated MCP reader;
separate outbox worker. A web or MCP login must not substitute for the Runner owner.
The existing web INSERT-only outbox profile must not become the worker's profile.

Current installed structure proof delegates to the exact seven analytics-reader
policy contract, explicitly with **no runtime/outbox policy support**. Without a
profile, any policy is refused; with it, anything except those exact seven reader
policies is refused. Therefore it must not be presented as already compatible with
31 runtime plus3 outbox policies merely because ordinary role tests pass.

Before any future role/outbox window, pin and review a dedicated compatibility
candidate against current source, exact closed policy/migration hashes and actual
runtime capability fingerprint; exercise its restore/refusal cases locally.
Then separately authorize installation and a new protected identity/profile record.
A changed application identity or structure/policy requires a fresh sealed plan
and backup/restore proof under the selected administrative maintenance identity.
Do not edit an old plan, borrow the administrative web candidate, relax unknown-
policy/sequence guards or automatically grant metadata access to pass a refusal.
The older Draft33 proposal is not evidence that these contracts are installed.

## Reproduction on existing Windows tools

After existing locked dependencies and a matching generated client are available:

```powershell
node node_modules/prisma/build/index.js generate --schema prisma/schema.prisma
python tests/issue57-role62/run-owned-local.py `
  --postgres-bin "$env:RUNNER_TEMP/pg/pgsql/bin" `
  --node (Get-Command node).Source `
  --dependency-root "$PWD" `
  --output-root "$env:RUNNER_TEMP/issue57-role62"
```

Use the existing test-only DATABASE_URL and disabled telemetry/update checks for
client generation; generation does not connect. Runtime URLs are created only
for the newly owned127.0.0.1 nondefault port. The harness requires an ownership
marker before cleanup, always stops its cluster and retains synthetic files for
review. It never searches for credentials or uses a Production fallback.

Local run is18.6;17.12 and18.7 execution are not claimed by this local receipt.
A focused step can reuse the existing guarded Windows CI job's installed tools;
it does not replace any maintenance safety check or create a new paid service.
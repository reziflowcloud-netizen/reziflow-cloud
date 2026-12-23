# Issue57 — integrated atomic deletion, split roles and worker

Coordinator7996475341 item3. This dependent test-only candidate starts directly
at Draft66 `62a6e7b218799b1822ca856bbd44232e0f167a8a`, itself based on released62.
It does not modify accepted58 or the released application. Application source,
Prisma schema/migrations, worker, cleanup-role SQL, certificates, dependencies and
Next configuration are unchanged from exact66. No integration code fix or extra
grant was needed by the exercised paths. Dublin and every earlier deployment
exclusion are preserved; this branch also disables automatic deployment.

[Sanitized local receipt](evidence/issue57-atomic66-split-role-20261223.json).
The immutable local receipt records pre-publication evidence, not future CI.
Exact-head CI results belong to the dependent PR. Accepted66's 12-test atomic
suite is retained separately and is not relabeled this candidate's new CI.

## Real database evidence

**23/23 new checks PASS** on a newly owned PostgreSQL18.6 loopback cluster with
actual Prisma5.22, actual66 route handlers, actual cleanup-worker service and
actual CLI. Web/worker use different generated synthetic passwords and restricted
SCRAM-authenticated logins. Only the fresh synthetic bootstrap owner uses trust.
Both roles have no administrative flags, memberships or relation ownership.
The owned cluster was stopped; all filesystem fixtures were synthetic temp files.
TypeScript noEmit, syntax, source-diff and whitespace checks PASS.

The accepted58 fixture blobs are copied unchanged under
`tests/issue57-atomic66/fixtures`: conservative52-table grants with three direct
SELECT/INSERT-only history tables, the historical32-RLS-table baseline and31
explicit runtime policies. They are review-only simulations, not Production
configuration. RLS authenticates the shared runtime identity; tenant boundaries
continue to require application organization predicates. No row-per-tenant RLS
claim is made. The exact66 migration adds the53rd application table.

[Source pins](../tests/issue57-atomic66/fixtures/source-pins.json) bind exact66
migration bytes, cleanup-role SQL and accepted58 fixtures. SQL text files that
Git normally normalizes are pinned as LF; migration bytes are pinned raw. The
migration remains blob `125c65036a2f5a70d02aad308d6cba51fdd9bc60`; cleanup-role
SQL remains blob `03036c41d2777e4a71e7929722f7928894fb5cc4`. No runtime grant is
silently inferred from the migration. Managed Data API default ACLs are simulated
before migration; the outbox revokes them and keeps ENABLE/FORCE RLS.

## Former unsafe reproductions now have positive protections

- Client deletion commits the existing parent/cascade policy without direct
  history DELETE. Fileless archived Case deletion preserves the same policy.
- A late database refusal on **each of Client, Case and Organization DELETE**
  preserves all seven fixture counts: Client, Case, Payment, Comment,
  StatusHistory, CommentRevision and CaseDocument. The organization remains;
  the outbox row count is unchanged and no file callback runs.
- Missing outbox INSERT permission refuses all three deletion paths with the
  same complete preservation. This tests refusal rather than granting more
  privilege to make the request pass.
- Successful Client/Case/Organization deletion enqueues only. The dedicated
  restricted worker observes committed deletion before executing a synthetic
  provider callback, then clears ciphertext and lease metadata on completion.

The old58 evidence remains valid for old62 and is preserved independently. Its
three known-unsafe assertions have not been edited or presented as new success.
Existing history retention and parent-delete cascades have not been changed.

## Boundaries and worker behavior exercised

- Normal CRM reads, task creation, notification updates and sequence use; tenant,
  employee-role and nonarchived Case refusals. Exact62 filtered bulk checks its
  organization-scoped CaseStatus query in memory, rejects foreign snapshots and
  refuses atomically without the existing CaseStatus SELECT grant.
- Actual unchanged middleware rejects DELETE with a signed `sharedDemo:true`
  cookie even without sessionMode. Request-auth context elsewhere is stubbed;
  this is not a new password-login or hosted browser rehearsal.
- Direct history UPDATE/DELETE, DDL, TRUNCATE, migration-ledger access and SET ROLE
  are denied. Raw permission assertions require SQLSTATE42501; syntax and
  constraint errors cannot satisfy them.
- Web enqueue-only outbox denies reads, state updates, deletes, TRUNCATE,
  RETURNING, missing/foreign transaction context and noninitial state. Worker
  denies CRM/history/ledger reads or writes, enqueue/delete/key movement,
  sequence use and schema creation. Worker guard refuses added column, sequence
  and schema rights, and refuses the owner or wrong expected role.
- Post-commit delivery failure retains encrypted payload and sanitized error;
  a newly created worker client retries successfully. Concurrent batches claim
  a single eligible job once while its live lease is held. An unexpired lease
  refuses delivery; an expired lease can recover. Retry10 enters manual_review.
  A wrong encryption key refuses before delivery and preserves retryable data.
- An isolated local file survives a wrong storage-identity marker, then is
  removed after the correct binding is restored. The actual CLI refuses
  disabled, verbose, missing-key and wrong-role launches without consuming that
  job. The valid CLI launch cleans only a separately bound synthetic local file.

Delivery is **at least once**. The five-second Promise.race timeout does not
cancel an already running provider operation. The fixture proves a single live
lease claim, not exactly-once provider execution or real-provider idempotency.
No Cloudinary, Dropbox, customer file, external model or other provider was used.
Real storage rehearsal and operator key/worker custody remain release decisions.

## CI and release limits

The new workflow targets the exact66 dependency branch as well as main. Its
separate clean PostgreSQL17.12/18.7 service matrix executes the same23 checks,
fresh migration and distinct password-authenticated roles; it does not depend on
the owner's computer or any Production secret. CI is not claimed before the
actual dependent-head run completes.

This evidence does not authorize or establish a Production role switch, Runner
installation, migration, worker activation, deployment, merge or SSL Enforcement.
Runner closed-v2 work and its restore/guard evidence are a separate dependency.
Current Production actor/input remain outside this synthetic fixture's scope.

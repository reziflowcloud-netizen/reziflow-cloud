# Atomic deletion and role readiness — current revision

December21 follow-up: the separate worker no longer infers local storage from its
checkout/public directory. Local targets bind an explicit storage identity at
enqueue; web and worker must validate DOCUMENT_CLEANUP_LOCAL_ROOT (absolute) and
DOCUMENT_CLEANUP_LOCAL_STORAGE_ID against an operator-created storage marker.
Wrong/missing storage proof refuses before DB deletion, or retains an already
committed job for retry/manual review. ENOENT is success only after that proof;
resolved parent paths cannot escape the root via symlinks. No legacy local-job
fallback. This outbox has not been released, so no Production job migration.
The marker is operator configuration on the actual persistent store, never a
tracked/deployment asset or a file copied into a worker checkout to pass a guard.

Actual restricted PostgreSQL regression now12/12: it enqueues/removes an actual
synthetic file in an explicit temporary store, proves a wrong marker keeps both
file and pending job, then completes on the correct root. An absent binding
refuses atomically even for an absent file. Existing deletion/history policy and
grant matrix unchanged. Both web/worker configuration must be reviewed together.

Operating plan uses a separately approved bounded internal worker on an existing
host with the required provider capabilities and exact pinned source, never CRM
owner credentials. A scheduled invocation processes at most3 jobs; overlap and
timeouts use the existing lease/retry/manual-review behavior. No public cleanup
endpoint, new paid host or scheduler installed. Before release, prove the actual
host/provider credentials and (if local files are in scope) the original persistent
filesystem with a synthetic web-to-worker read/delete/restart rehearsal. A matching
marker is a configuration check, not independent proof of a shared filesystem.
Vercel ephemeral/read-only paths or a different checkout do not satisfy that gate.
If the existing deployment has no suitable persistent store, local file cleanup
remains refused; do not silently migrate files or change retention policy.

No Production change. Draft36 stays independent from main; the Next security
baseline must precede its release and the union is tested before approval.

## History and atomicity

Removed redundant explicit StatusHistory DELETE in Client/Organization deletion
and LeadContactHistory DELETE in Organization deletion. Their EXISTING foreign
keys already cascade on parent deletion. The outcome and user policy therefore
stay the same: history is preserved while its parent exists and follows the
existing approved parent-delete cascade afterward. Direct UPDATE/DELETE on the
three protected history tables remains unavailable; no new grant or privileged
deletion function bypass was introduced. This is not indefinite immutable history
after a parent is deleted; changing that policy needs a separate product decision.

All Client/Case/Organization database writes, locks and encrypted outbox insertion
remain atomic. Foreign-Case ownership is locked/rechecked before cascades. Late
failure preserves every child and prevents any external cleanup.

## Outbox and worker profile

The web runtime now ONLY enqueues. No file removal occurs inside or after the web
request; it returns durable pending counts. A separately authenticated worker
claims up to3 jobs per batch after commit; leases, bounded provider calls,
backoff/ten-attempt manual-review boundary and payload erasure after success stay.
No admin/CRM connection fallback, public worker endpoint or active schedule.

The additive Draft-only migration enables AND forces outbox RLS, revokes PUBLIC
and managed anon/authenticated/service_role defaults. Existing managed defaults
are explicitly simulated in fresh QA before migration. No Production migration
or grants were executed. New tables cannot silently inherit a runtime profile.

Review-only [owner grant procedure](../scripts/security/cleanup-role-profile.sql):

| Identity | Outbox rights | Restrictions |
|---|---|---|
| CRM web | INSERT only | RLS requires transaction-local organization and initial pending state; cannot read encrypted payload or update/delete/truncate jobs |
| Cleanup worker | SELECT plus UPDATE of payload/state/lease/retry fields only | Cannot insert/delete/truncate jobs, move organizations, read CRM tables or migration metadata; no owner/admin membership/BYPASSRLS |
| Migration owner | schema ownership/explicit provision | Not used by web or worker |

The transaction-local organization setting cannot persist through pooling. It is
an internal application context, not a substitute for request authorization.
PUBLIC has no table privileges; policies additionally require the exact runtime/
worker current_user. Literal role-name predicates avoid shared-role OID dependencies
in public-schema dump/restore. They do not authorize any other login or inherited
member identity. The Runner accepts only a separately pinned closed policy contract;
arbitrary public policies remain blocked.
Worker verifies actual current/session role, no privileged flags or memberships
and forbidden CRM/outbox capabilities before reading work. Standalone Node24
entry `scripts/document-cleanup-worker.mjs` defaults disabled, requires an explicit
worker URL/role/key, strict TLS for remote targets and a small connection pool.
It outputs fixed counts/status only. Encrypted payloads/provider errors/paths and
credentials never enter responses or logs. Worker credentials need not be added
to the CRM web environment; provision only in the approved worker execution context.

## Tests and release gates

Local real PostgreSQL18.6 tests10/10 and TypeScript PASS. CI uses fresh PostgreSQL
17.12 and the actual restricted LOGIN identities. Tests prove Client deletion
without history DELETE, baseline outbox refusal/rollback, late errors, foreign
links/concurrency, archive/role/tenant guards, managed-default revocation,
enqueue-only RLS, separately restricted worker success and Organization cleanup
after its row is gone. External storage is mocked; no actual files or CRM data
from Production are used. Exact-head CI is recorded on Draft36.

Before release: approve/provision the narrow owner/runtime/worker profile,
encryption key and protected worker context; validate keys/Cloudinary/Dropbox/local
storage capabilities in staging; configure bounded recurring worker/alerts and
manual-review ownership. The migration remains additive on feature rollback;
disable new deletion entry points if needed, preserve encrypted pending work and
the key, drain safely. Do not down-migrate/drop outbox or revert to pre-transaction
file deletion. No automatic rollback or credentials/roles have been changed.

## Final path review

Single document DELETE and comment-attachment DELETE now use the same transaction, tenant/parent row lock and durable outbox. The document path preserves its local/Dropbox/Cloudinary cleanup behavior; the comment path preserves its existing Cloudinary-only cleanup policy. External storage is never called by these web handlers. An injected late CaseDocument DELETE refusal leaves both record and file intact and rolls back the queued work. Actual restricted PostgreSQL regression: 11/11 PASS. Cleanup keys must be canonical 32-byte base64. No history policy or grants widened.

## Worker capability drift follow-up

The runtime guard now checks every public CRM relation and column, forbidden outbox column updates, sequences, schema/database creation and executable public SECURITY DEFINER functions. An isolated real-role regression grants User.password SELECT, outbox organizationId UPDATE, Employee sequence USAGE or public CREATE one at a time: each is refused; restoring the exact profile succeeds. No reviewed grants are widened. CLI refuses verbose query-engine/debug logging and explicitly sets Prisma log[].11/11 PostgreSQL tests pass with these extra negative cases.

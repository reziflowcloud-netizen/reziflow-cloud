# Atomic deletion preparation — 2026-12-15

Historical first revision. The current [role/outbox readiness update](atomic-deletion-readiness-20261215.md)
supersedes inline cleanup and the history-permission blocker below. Existing FK
cascades now replace redundant direct history deletes, web is enqueue-only and
the reviewed separate worker profile passes actual restricted-login tests10/10.

Independent Draft from released main3bfbb18f0af614d6849667308f046679eb95000e.
No merge, Production deployment/migration, role/grant/environment change or
Maintenance Runner execution is authorized or performed.

## Behavior

Client DELETE previously removed Payment/Comment rows before a later protected
StatusHistory refusal. All PostgreSQL reads/locks/writes now share one interactive
transaction. Permission/FK/late-statement failure rolls back every related change.
Case deletion locks/rechecks the scoped archived Case, captures files, deletes
scoped automatic tasks and the Case in one transaction. Organization deletion
serializes the last-organization check, locks the target and Cases, and keeps all
related DB writes atomic. Original owner/admin/system-admin and archive rules,
history deletion/cascades and user-visible retention policy are preserved.
No history DELETE grant is added to the limited role. Client deletion refuses
foreign-tenant Case references rather than cascading into another organization.
All referencing Cases are locked before that ownership check; a real concurrent
tenant-change regression proves the check cannot race an FK cascade. Organization
deletion also locks its Clients/referencing Cases and refuses foreign Case links.

External cleanup never runs before DB commit. A transactional DocumentCleanupJob
outbox survives organization deletion (no FK to that organization). AES256-GCM
payloads are authenticated to org/job IDs and contain file references and any
needed Dropbox capability; no plaintext credential/file payload in responses or
logs. New DOCUMENT_CLEANUP_ENCRYPTION_KEY is required for jobs; absence refuses
the deletion before any DB/file removal. Key setup is a separate release gate,
not an environment change made here. Keep the key stable while jobs are pending;
review a key-ring/re-encryption procedure before future rotation.

Post-commit processing claims durable leases atomically, processes at most3 jobs
per request, bounds each wait to5s and keeps errors/pending work durable. Retry
has a backoff and ten-attempt manual-review boundary; successful jobs erase the
encrypted payload. Retrying external deletion is at-least-once, not distributed
exactly-once. A provider call can finish after a local timeout; existing uploaded
asset identifiers must not be reused, and ambiguous/missing-target outcomes need
operator review. No raw provider error, file path or secret is returned. A worker
or operator can resume expired/pending leases using processDocumentCleanup;
no Production scheduler or public cleanup endpoint is introduced.

The previous Client scope cleaned Cloudinary resources; Case scope also handled
Dropbox copies; Organization scope additionally handled local files. These scopes
are retained. Cloudinary's storage version/resource-type fields are no longer
mistaken for a Dropbox target unless provider/copy metadata actually identifies
Dropbox. Public file helpers elsewhere are unchanged.

## Schema and role gates

One additive **Draft-only** migration creates the outbox. RLS is enabled, PUBLIC
privileges revoked, and no application role policy/grant is supplied. The old
52-table restricted-role fixture is unchanged. File-bearing deletion is expected
to fail atomically under that profile until a separately reviewed private-table
ACL/RLS/worker/key plan is approved. Do not bypass RLS or broaden history grants
to make this work. Current staging/admin tests prove successful post-commit flow;
limited-role tests prove safe refusal and successful existing no-file Case cascade.

There is no claim that role cutover is now ready. Explicit history DELETE in
Client/Organization flows remains refused by the protected profile. Retention
policy and Maintenance Runner compatibility require separate decisions.

## Verification

tests/atomic-deletion.mjs uses PostgreSQL18.6 locally /17.12 in CI, actual restricted
LOGIN and actual route handlers/services. External storage is mocked. It checks:

- Client history-permission refusal preserves every parent/child count.
- Successful DB deletion precedes the first external call; cleanup failure leaves
  encrypted durable work and a retry can finish it.
- Late PostgreSQL denial rolls back children and outbox for Client and Case;
  external-call count stays unchanged.
- Archive, foreign tenant and non-admin Case refusals; restricted archived Case
  success with original cascades and scoped task cleanup.
- Organization rollback/success and post-commit external timing.
- New outbox permission refusal without grants being widened.

TypeScript and9/9 local PostgreSQL tests pass. Exact-head CI is tracked on the
Draft; no synthetic test runs against a default or Production DATABASE_URL.

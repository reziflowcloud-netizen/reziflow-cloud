# Case comment editing verification

The comment's original author label and creation time are immutable. Old
comments have no trustworthy user ID, so only a same-organization owner or
admin with Case access can edit them. Do not infer identity or backfill by
display name. New comments record the authenticated User ID.

The additive migration creates only `CommentAuthor`, `CommentRevision`, and
an index on the new table. It does not alter historical `Comment` rows or
require a backfill. The latest revision number is the edit version; the
parent Comment row serializes all revision writes.
Previous text and editor attribution are stored in the same commit as the
edit and cascade with comment deletion. The Case response includes only the
latest edit's display metadata, not internal IDs or historical text.

Local regression: provision an empty, disposable PostgreSQL database named
`lead_assignment_qa` on a non-default loopback port. Set the test-only
`LEAD_ASSIGNMENT_QA_URL`, then run:

```sh
npx prisma generate
node tests/lead-assignment-qa/run.mjs
node --test tests/case-comments/postgres.mjs
```

The first harness materializes the current schema in the disposable database.
The second uses real PostgreSQL and the Case routes to test authorization,
revision history, conflicts, rollback and old-shape records. It substitutes
only the authenticated session.

Run the unchanged Windows Maintenance Runner rehearsal from a clean,
committed checkout:

```powershell
pwsh -NoProfile -File tests/local-maintenance/full-preflight.ps1 -PendingMigration 20261210090000_case_comment_revisions
```

For old/new application compatibility, set `COMMENT_COMPAT_OLD_CHECKOUT`
to a checkout matching the released main tree, with its own generated
Prisma client. Then run `pwsh -NoProfile -File tests/case-comments/compatibility.ps1`.
This seeds a historical comment before the migration, calls the existing
Runner's disposable migration function, and verifies the old read/create
path and new Case handlers against the migrated database.

Future release (separate authorization required):

1. Review the exact draft HEAD and migration checksum; verify the expected
   main, CI, restore evidence and rollback deployment. Resolve any
   `RESTORED_DATA_MISMATCH`; never reuse a sealed plan from another checkout.
2. From the approved checkout run the existing Production PREFLIGHT, then
   separately approve the plan for the single migration. Use only the Runner
   for APPLY. Stop on any guard failure or uncertain result; do not retry an
   attempted plan or apply SQL manually.
3. Before merging, verify the ledger and schema changes and confirm the old
   application still reads and writes comments. If verification fails, stop.
4. Merge the reviewed HEAD only after authorization. Wait for automatic Vercel
   Production deployment, check the deployed SHA and smoke-test comments.
   The preceding application deployment is the rollback candidate; do not
   drop the additive tables or rerun the migration as part of app rollback.

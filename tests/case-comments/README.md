# Case comment editing verification

The comment's original author label and creation time are immutable. Old
comments have no trustworthy user ID, so only a same-organization owner or
admin with Case access can edit them. Do not infer identity or backfill by
display name. New comments record the authenticated User ID.

The additive migration must be applied through a separately authorized
release before serving the new application. It needs no data backfill.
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

The first harness materializes the current schema in the disposable
database. The second runs the actual migration DDL separately over an old
comment fixture, then uses real PostgreSQL and the Case routes to test
permission boundaries, revision history, conflicts and rollback. It only
substitutes the authenticated session; the app, Vercel, and Production
databases are not involved.

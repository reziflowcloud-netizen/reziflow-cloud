# Notification follow-up — 2026-12-14

Separate corrections for [baseline A/B](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/26#issuecomment-7566467107).

- A: transaction fixture implements and asserts the exact scoped User lock and Serializable contract. Explicit foreign-user, foreign-tenant and ten-device rejection checks. No Web Push application changes.
- B: cursor validity remains scoped to authenticated tenant/user. The tuple boundary reads the stored timestamp directly in a scoped PostgreSQL subquery, preserving timestamp type/precision, visibility predicate and descending timestamp/id ordering.
- Mandatory `notification-regressions.yml` initializes a disposable PostgreSQL 17.12 database with repository migrations and runs the notification suite plus the new cursor regression. No secrets or Production access.

Local: Node 24.14 / Prisma 5.22 / PostgreSQL 18.6, all 55 existing migrations on a new loopback database. `npm run test:notifications`: **75 passed, zero failed/skipped**. TypeScript: PASS.

The focused regression uses 95 rows with timestamp ties over four pages (30/30/30/5), checks exact ordering/completeness/uniqueness, foreign/missing cursors and entity visibility inside explicit UTC, Europe/Warsaw, America/New_York and Pacific/Honolulu transactions: **5/5 PASS**. A separate slug prefix prevents parallel cleanup interference.

Evidence limit: the first full-suite run with the cluster's default Europe/Warsaw zone exposed three pre-existing push-delivery assertions (four node:test failures counting the parent); that suite passed with the synthetic cluster default UTC. Those other delivery timestamp comparisons are outside A/B and unchanged. This does not claim that every notification operation is timezone-independent. The new pagination regression passes all four zones explicitly; it does not force its tested sessions to UTC. No real push-provider delivery/browser registration was attempted.

Keep Draft. Branch deployment is disabled in `vercel.json`. No merge, deployment, Production migration, PREFLIGHT/APPLY, settings changes or historical data repair.

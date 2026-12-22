# Issue57 - static client inventory follow-up

Base: PR59 exact2a8fac0aef9cb0b2870d064294c54d7e8173465b on released #56.
Test-only changes; no CRM runtime code, environment, database, credential or SSL
change. No provider/Stripe requests. This is source/build evidence, not deployed
configuration, active-session coverage or runtime trust attestation.

## Reconciled app paths

The original API-only scope contained117 route.ts files,114 reaching the shared
Prisma module. The complete app route-handler inventory contains119 routes,
116 reaching that same module. The two additional paths are conference/demo and
notifications/open/[id]; the latter uses a literal dynamic import. Both are now
included in public-CA trace checks.

Three routes have reviewed non-database behavior: api/auth/logout clears a cookie,
api/conference/demo/exit verifies a signed demo cookie and redirects, and
api/meta/data-deletion returns static request instructions. Their exact list is
checked; a new unclassified route fails inventory. There is only one direct
PrismaClient construction in src, in src/lib/prisma.ts. Register checks URL
presence and uses the same shared client. No alternate pg/postgres driver found.

Computed environment accesses were reviewed without reading any values:
entityWrite uses an entity compatibility flag; metaLeadAds uses a numeric-page
token name; metaLeadAdsAuthorization chooses a fixed shadow/live allowlist name.
The inventory checks these paths and their exact key expressions. This is manual
source classification, not general data-flow proof. New computed module names,
unresolved local modules or unreviewed dynamic keys fail instead of disappearing.
Windows resolution now normalizes TypeScript's returned path separators.

## Non-app client reconciliation

| Source family | Driver/transport | Classification and cutover requirement |
| --- | --- | --- |
| scripts/run-notification-job.mjs and notificationJobCore.mjs | HTTPS caller | Calls existing internal notification API; does not open PostgreSQL. Database work belongs to the shared app client. |
| setup/rollout/prepare/verify notification scripts | Provider HTTPS or offline artifact | No direct Prisma construction; not an additional database connection. Do not rerun provider mutations. |
| scripts/check-db.js, create-dev-admin.js | Independent Prisma5.22, loads local .env | Legacy operator tools; not covered by app URL/traces. Do not execute against Production. Inventory actual authorized use privately or classify as retired before cutover. check-db also selects identifying User fields, so it is unsuitable as a TLS probe. |
| backfill-employee-user-identity.js, backfill-lead-responsible-access.js, reconcile-staff-assignments.js | Independent Prisma5.22 | Explicit operator scripts, not running app code. No execution here. Any future approved use requires its own strict profile; no backfill/repair authorization implied. |
| prisma/seed.js | Independent Prisma5.22 | Seed is outside build; do not use against Production or as a health check. |
| scripts/vercel-migrate.js | Prisma CLI child, DIRECT_URL mapped to DATABASE_URL | Explicit guarded maintenance only, never install/build. Existing host/target/confirmation checks remain. No migration executed. Installed Runner requires separate protected-profile inventory. |
| Remaining25 scripts with direct PrismaClient construction | Disposable QA utilities | qa-* files, document-checklist-dry-run, seed-decision-review, seed-staff-routing-v2-qa and setup-iphone-qa. Not production clients by filename alone: confirm guarded target at use; never run unclassified legacy QA on cloud URLs. |
| GitHub Actions DB jobs | Disposable service PostgreSQL or locally installed test PostgreSQL | Source values explicitly synthetic/loopback. Framework, Meta, notifications and maintenance jobs do not establish active Production client configuration. No Production migration workflow was invoked. |

The31 independent constructor sources in scripts/prisma are inventory entries,
not evidence that31 clients are active. Scheduled tasks, ad-hoc consoles and
external imports/exporters cannot be excluded from Git alone; obtain the complete
owner/operator active-client inventory before Enforcement. Future MCP private
runtime/publisher and restricted reader remain separate clients with their own
already recorded rights/TLS gates; this main-based source does not contain them.

## Local verification

- Five synthetic AST fixtures PASS: literal dynamic imports/reexports, computed
  import/unresolved-module refusal, aliased Prisma construction/bracket URL
  detection, type-only exclusion and unknown dynamic environment classification.
- Source-only inventory PASS:119 total/116 shared, no environment values/network.
- Clean Next16.5.3/Prisma5.22 dummy unreachable database build PASS on Windows;
  TypeScript PASS. No .env file used in this new worktree, no database access.
- All116 matching route-handler traces contain exactly one approved CA with
  identical bytes; file SHA256
  1dcaafbf6fda7f21e34ff35825c1a1354408ea11e5839157e690af851c73453a.
- framework-artifacts PASS:52223 traced entries; no private QA/environment/Runner
  artifacts. Entry count is platform/build specific.

The source fixtures and new helper must be added to the existing framework CI
path/step when this follow-up is integrated. Linux CI at the new exact head is
still required. The inherited PR59 Linux proof remains valid for its old114
API-route scope; do not label it as evidence for the expanded116-route version.
Actual hosted CA location, protected deployed configuration and runtime strict
trust/connection tests remain separate gates. No SSL cutover GO claimed.

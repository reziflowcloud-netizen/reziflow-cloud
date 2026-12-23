# Issue57 — single C1 decision and recovery packet

Historical continuation for coordinator7996475341. The current, single decision
packet for coordinator8000262052 is [here](issue57-decision-8000262052.md).
The earlier evidence below remains scoped to its exact source and date.

Current authority: coordinator [7996475341](https://github.com/reziflowcloud-netizen/reziflow-cloud/issues/57#issuecomment-7996475341).
The accepted [previous packet at exact #58](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/57207a885e64472f80cca4656d466f96c84d3ec6/docs/issue57-client-release-recovery-20261222.md)
and all its evidence remain immutable historical records. This continuation adds
only the authorized bounded R2 precheck, isolated dependent candidates and their
new evidence. A Draft, local test or green CI does not authorize an installation,
release, credential selection, role switch, migration or SSL Enforcement.

## Source and recovery boundaries

Selected released #62 remains `672f3cb2301c27ab1a4963cf912dd6378a14a4a0`.
The separately prepared [inactive #62 recovery record](evidence/issue57-c1-inactive-62-recovery-20261223.json)
is retained, readback-verified, contains no credential and authorizes no activation.
The prior inactive #56 proposal is not overwritten or reinterpreted. No fresh
deployment/alias read was performed by this batch. The installed Runner remains
`7e6ba826f01cb962a8f490ce48d4f278645a1d9e`, with its existing protected profile,
launcher and sealed records unchanged.

The actual current Vercel process actor/captured DB input/equality are still
**UNKNOWN**. Local administrative credentials remain unapproved. R1 is explicitly
**unapproved and unavailable on #62**. The [bounded non-public proposal](issue57-c1-current-process-proposal-20261223.md)
already defines a minimal actual-shared-client proof; adding instrumentation is
not needed for this batch. A future instrumented build would be a different
artifact and could attest only its own process. It cannot retroactively attest #62.
Do not invent a public SQL endpoint, extract credentials, borrow an administrator
or claim that a standalone driver's identity is the running application's identity.

## Bounded R2: terminal UNKNOWN at the access prerequisite

[New R2 attempt and sanitized receipt](issue57-r2-7996475341.md). The target was
privately matched against the original operator source/configuration. Exactly one
project-metadata verification call returned `INVALID_ARGUMENT`. It did not establish
remote target/access verification or metadata availability/coverage. Per the
coordinator's stop condition, **no log query or SQL connection followed**. No retry,
alternate route, new access/grants, live snapshot, broader lookup or polling.

Both original unclassified connections remain unattributed; provider retention
and continuity are UNKNOWN. No absence-of-events conclusion is drawn from a failed
precheck. The authorized potential range is strictly
2026-12-22T16:06:49.206Z–16:08:49.206Z around the retained client-result anchor
16:07:49.206Z, not a reconstruction of the unretained SQL start/end.
The [original session review](issue57-c1-install-session-review-20261223.md) retains
all original limits: grouped counts only, four provider-labelled/two unclassified,
zero counted active (not proof all idle), one unclassified connection with backend
TLS. Any further historical attempt needs a concrete coordinator decision resolving
the failed existing-access prerequisite; no new access is requested by this packet.
E1 residual inventory risk remains separate.

## Atomic deletion and closed Runner compatibility candidates

[Exact #66 static boundary review](issue57-source66-review-20261223.md):
`62a6e7b218799b1822ca856bbd44232e0f167a8a` ports atomic deletion onto selected #62;
accepted atomic CI12 tests including suite passed, none skipped. Migration and
outbox role SQL remain pinned. Auth/demo/status resolver/bulk boundaries are retained.
The old [#62 fixture evidence](issue57-c1-role62-local-20261223.md) remains preserved:
its17 passing assertions deliberately reproduced three unsafe outcomes and did
not make that released source safe for a role switch.

The current dependent integration and Runner reports below distinguish corrected
candidate results from those historical reproductions:

- [Atomic/worker Draft #67](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/67),
  exact `812926a1b824af911001862da2efdb7d9a782fb1`, immediate parent exact#66.
  [Pinned report](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/812926a1b824af911001862da2efdb7d9a782fb1/docs/issue57-atomic66-split-role-20261223.md):
  23/23 owned PG18.6 checks PASS with actual Prisma5.22 handlers/worker/CLI and
  separate SCRAM logins. All three old unsafe reproductions now prove complete
  rollback including CommentRevision/outbox and zero precommit file effects.
  Scoped CaseStatus/demo/tenant/history controls retained. Actual CLI refusal/bound
  local-file delivery, worker leases/retries/restart/concurrency/key refusal PASS.
  No app, worker, migration, grant SQL, CA or dependency change; no grant widening.
  All owned clusters stopped. Exact-head [CI51362019886](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51362019886)
  passed2/2 jobs on PG17.12/18.7 with zero skipped steps; actual job logs each
  confirm23/23 checks and the three positive rollback protections. Immutable
  pre-publication local receipts remain separate from this later CI evidence.
- [Closed Runner v2 Draft #68](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/68),
  exact `1ba52140090b20048f66ac0d65fd9655b8e42105`, dependency base exact#67.
  [Pinned report](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/1ba52140090b20048f66ac0d65fd9655b8e42105/docs/issue57-runner-v2-7996475341-20261223.md):
  first-publication source1b165cf role evidence is PG17.12 52/52 and PG18.6 53/53
  PASS, the latter adding transactional conflicting-policy rollback/ACL preservation.
  Earlier broad-reader41/48 runs were superseded before publication. V1 checker,
  its reviewed SQL and historical Runner fixture retain exact accepted#58 blobs;
  the positive v1 regression is extended with actual JSON cases. V2 pins exact#66
  migration/role SQL and exact#65
  reader31 SELECT columns across seven tables; table-wide/sensitive/new-column
  grants refuse. Complete capability proof enters the sealed target fingerprint.
  Snapshot/public restore, missing roles, separate ACL restore, conflicts and drift
  tested. No automatic provisioning or stage advancement. Generic SQL guards are
  unchanged except a separate opt-in exact-byte migration audit. Full pending
  outbox transition/PREFLIGHT remains **NO-GO** without its reviewed stage model
  and separately approved postmigration provisioning/profile windows. Installed
  Runner and existing profiles/plans were not changed. All owned clusters stopped.
  The real configuration path exposed an integer-width bug: ConvertFrom-Json
  produces Int64, while the initial validator accepted Int32 only. The repair
  accepts only Int32/Int64 integer2 in v2; a copy-only adapter supplies integer1
  to the unchanged v1 checker, retaining all original/unknown fields. Strings,
  doubles, booleans and unknown fields still refuse. [Actual JSON/config proof](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/1ba52140090b20048f66ac0d65fd9655b8e42105/docs/issue57-runner-json-profile-repair-20261223.md):
  PG18.6 v2 65/65 and v1 30/30 PASS through Read-MaintenanceConfig.
  The initial CI1b run51365297158 was9/10, overall FAILURE, on the inherited
  FIXTURE_PENDING_NOT_LAST ordinary fixture. [Corrected ordinary lifecycle](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/1ba52140090b20048f66ac0d65fd9655b8e42105/docs/issue57-runner-ordinary-fixture-20261223.md)
  now passes locally with current Runner/guard, exact released62 schema55 and
  six locked Prisma CLI packages in a marked disposable Git source. Current56
  remains separately reconciled as exact55+only pinned66 outbox; generic audit
  still refuses outbox. The frozen positive is not full pending66 readiness.
  Prior measured receipts remain unchanged. Final [exact-head ten-job CI51372321413](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51372321413)
  completed **10/10 jobs PASS, zero skipped jobs or steps** on source1ba5214.
  Actual logs confirm65/65 v2 on17.11/17.12/18.6/18.7 and30/30 JSON-configured v1
  on18.7, plus five cross-version restores and the ordinary/lock/full lifecycle.
  [Guarded job158720166074](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51372321413/job/158720166074)
  confirms the current56-chain refusal/pin boundary, current1ba Runner on exact62
  schema55, full preflight/backup/restore/migration PASS, no-migration skip without
  a new backup and verified cleanup. This completes the authorized isolated batch,
  not the separately gated live role/outbox transition or C1/E1 decision.

The combined source chain is **#66 → #67 → #68**. The Runner candidate was rebased
onto the exact tested integration head before first publication; runtime and
application inputs remained unchanged, with the deployment exclusion union
retained. Only trailing whitespace in a test was cleaned for publication, with
the prior executed-local-script hash retained. Exact-head CI validates that final
script. JSON and ordinary-fixture corrections were added as new commits after
first publication. No published branch was rewritten and no live merge/deployment occurred.

Four identities stay separate: authorized maintenance/migration owner, limited
CRM web actor, isolated MCP reader and distinct outbox worker. Direct history
UPDATE/DELETE, DDL, TRUNCATE, ownership, BYPASSRLS and maintenance membership are
not granted to make application tests pass. Route tenant predicates remain necessary
beside shared runtime RLS. File delivery tests use isolated stubs only. Worker
delivery is **at least once**, including a possible completion after timeout;
do not claim exactly-once behavior or actual storage-provider readiness.

The installed v1 contract is not silently broadened. A separately reviewed v2
candidate must bind exact supported policy definitions/RLS flags, migration bytes,
capabilities and restore semantics, refusing drift and conflicts. The new source
does not install a profile or alter a sealed plan. Physical binding, source/ledger,
TLS, strict schema/sequence/default-ACL, lock, backup/restore, freshness/consumption,
interactive approval and final checks remain separate requirements. Public-data
restore with no owners/ACL does not restore Production logins/grants/private-store
data or prove credentials/worker readiness.

## Reused accepted evidence, without repeat trials

| Subject | Accepted result | Boundary |
| --- | --- | --- |
| #58 `57207a885e64472f80cca4656d466f96c84d3ec6` | CI4/4 workflows; Runner10/10 jobs; new PG18.7 role fixture17/17 | Preparatory evidence; intentional unsafe #62 outcomes remain historical; never an installed-role approval |
| Proof #63 `164f7ea10650eba3c24cb72b0f10d97f8986024d` | Four unchanged proof files;119 handlers/116 CA traces; CI5/5 | Build/source proof only; NEVER MERGE; not current actor/runtime trust |
| Analytics #64 `13cf12758b291990714907521163209ecad86cb5` | Fifteen preserved Analytics blobs; CI6/6 and398 accepted status assertions | Draft/unwired; supersedes conflicting #55; k=5/suppression/immutable publication unchanged |
| MCP #65 `a3e3e18f22acf1a266d6d43eb1bc6b58a3e7b324` | CI3 workflows/7 jobs, zero skipped; OAuth9/9, totals10/5, isolation/revocation/demo, Linux loopback HTTPS | Dependent on exact #64; OFF; no new live vendor/public-ingress trial or Production activation |
| Actual Next rehearsal #61 `c3218065c9435a7a71ff1681518f30d2f2c22d13` | Accepted actual password/scoped reads and same-instance cold/warm/reconnect | Original #56-derived synthetic candidate only; endpoint retired, separate DB PAUSED; NEVER MERGE/promote |

Accepted vendor/Preview/installed-driver/history/Stripe checks were not repeated.
Analytics still preserves bounded READ ONLY queries, immutable organization-wide
releases, k=5 and joint suppression/complement protection, Meta classification and
cohort/current-inventory distinctions. No new privacy mechanism/refresh was activated.
Small organizations can receive mostly suppressed results; do not lower k or promise
live reporting.

## Concrete remaining decisions and release order

1. **Actor/input/provenance:** select an attributable installed-input record or
   explicitly approve an exact protected replacement/privilege envelope. R1 remains
   unapproved/unavailable; the inactive recovery record contains no DB input.
   A successful local restricted-role test does not approve any existing actor.
2. **Restricted-role/outbox alternative:** independently review the new dependent
   atomic/worker and Runner candidates, exact compatibility composition, key custody,
   separate worker execution and real storage rehearsal. Authorize concrete source
   installation, outbox migration and role/grant windows separately. No installation,
   migration, key loading, grant change or worker schedule is performed here.
   Keep the exact role SQL unchanged and apply any separately approved future
   owner-controlled grant/policy batch transactionally: psql
   `--single-transaction --set ON_ERROR_STOP=1` with the reviewed file, privately
   selected target/identities and no password on the command line. Existing-policy
   conflicts must roll back earlier grants and stop; never drop/replace policies
   automatically to make a repeat script succeed. A public-data restore is not a
   grant/profile installation. No such batch is executed by this packet.
3. **C1 request:** bind exact selected source/build, privately approved input/actor,
   immutable pre-C1 target/alias, configuration delta, operator/time window, health
   checks and recovery authority. Planned DATABASE_URL TLS keys remain
   sslmode=require, sslaccept=strict, canonical bundled sslcert and pgbouncer=true.
   Preserve approved target/credential/limits/unrelated parameters. DIRECT_URL,
   topology and roles stay unchanged absent their own authority. A local diff is
   not proof of the captured Vercel input.
4. **Future-build proof and health:** within its separately approved release window,
   attest that selected future process, its actual shared client, identity/privilege
   envelope, frontend trust/CA resolution and health. SQL backendTLS is not frontend
   TLS proof. Stop on mismatch; no weaker TLS, fallback target or widened rights.
5. **Recovery:** use only the specifically approved retained immutable deployment,
   preserving #62/demo guards. It restores neither project settings nor write-only
   DB inputs. **Freeze future builds after immutable rollback** until authoritative
   prior input is restored by its custodian or a separately reviewed replacement
   is approved. Rebuilding an old SHA captures current settings and is not restoration.
   No automatic rollback or credentials/roles recovery is authorized.
   Compatibility is conditional on the role stage: the retained #62 artifact is
   **not a safe fallback after activating the restricted role/outbox stack**.
   Accepted #58 evidence reproduces its partial Client deletion under those history
   restrictions; #66/#67 supply the atomic protection. Before any such role switch,
   select and validate a retained immutable artifact preserving both #66 atomic
   deletion and #62 tenant/demo/CaseStatus guards, or keep the switch NO-GO.
   Do not restore an administrative credential/grant merely to make old code run.
   Any separately authorized worker recovery must pause delivery explicitly and
   retain encrypted jobs and their distinct cleanup-key custody; do not drop the
   outbox or replay jobs automatically. Completed external deletion cannot be
   undone by a database or application rollback. None of these recovery operations
   is executed here.
6. **E1 / SSL Enforcement:** a later separate decision after actual strict C1 client
   proof and readiness/residual inventory handling. Existing observed Pooler
   backendTLS=false stays explicit. Two historical origins remain UNKNOWN; choose
   a concrete bounded follow-up or explicit residual-risk disposition. No toggle
   or reversal is performed. A pre-C1 artifact is not an automatic strict-compatible
   post-Enforcement fallback.
7. **Analytics/MCP:** #64/#65 stay dependent Drafts, OFF/unwired. Reconcile again on
   the eventual released baseline. Separate reader/private clients, approved release
   pins, no recompute fallback, consent/revocation and demo restrictions remain.
   Installation OFF, first real-organization privacy/consent/pilot, and catalog
   publication are separate future decisions. No chat/model/API-key UI.

C1 remains **NO-GO pending actor/input/runtime/recovery decisions**. New isolated
candidate evidence is not permission to switch roles or enable E1/MCP. No Production
DB/provider changes, environment/role/grant/migration/deployment/merge/Enforcement
operation, new Preview, Stripe/vendor rerun or paid provisioning is included.
Keep historical combined #33/#34/#35/#54 and conflicting #55 out of the selected
application release. #30 and unrelated backlog remain preserved.

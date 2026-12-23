# Issue57 — ordinary full-preflight fixture correction

The first-publication Runner source `1b165cfcbef3390317a9d741b088d5a4315b3f12`
had **9/10 CI jobs PASS**. Its guarded job passed the ordinary Runner suite,
lock refusals and original reader-v1 checks, then stopped at
`LMR:FIXTURE_PENDING_NOT_LAST` in the inherited full-preflight fixture:
[run51365297158](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51365297158),
[job158695808038](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51365297158/job/158695808038).
That run is a failed full workflow, not a complete PASS.

The inherited default selected the October migration although later migrations
already existed. Blindly changing it to December10 also fails on #66, because
the outbox migration is now last and is deliberately unsupported by the generic
SQL auditor. The correction does not ignore a pending outbox or catch a failed
positive as success.

## Explicit ordinary source and separate current-chain coverage

The test creates a **new marked, private, disposable Git source** containing:

- A byte-verified regular copy of the **current Runner code and deployment guard**.
- Exact Git bytes of released #62
  `672f3cb2301c27ab1a4963cf912dd6378a14a4a0` schema and its **55 migration files**.
  The selected final ordinary migration is December10 comment revisions. Seed
  scripts are outside this explicit schema/migration projection and are never run.
- Exact matching frozen/current package and lock inputs, plus regular byte-verified
  copies of the complete six-package **locked Prisma CLI runtime dependency
  closure**, with installed versions and declared dependency maps checked against
  the lock. The unrelated Next/browser tree is not needed for migrate-deploy.
- Its own clean synthetic Git checkpoint and provenance manifest. No template
  hooks, signing prompt, junction, hardlink, alternate CLI, Runtime Repo override
  or weakening of production Runner source pinning is introduced.

The Runner executes from its normal script-relative source inside this mirror.
Current code bytes are compared with the checked-out candidate; frozen data-file
Git bytes are checked again after the synthetic commit. The resulting checkpoint
is **only an owned test fixture**, never a Production approval or release SHA.

Before the ordinary positive, the test independently requires that the actual
current source chain has exactly **56 files**: all 55 released #62 migration blobs
unchanged plus only the exact #66 outbox hash
`0add7f9706b800330d9fca5e04fa4fe231fc2b5392c6993e596c822814ff7138`.
The generic auditor must still refuse it, and its separate opt-in v2 source pin
must match. Any other difference stops the fixture. Current-chain checksum and
actual outbox role/policy/handler/worker coverage remain in their separate
existing tests; the ordinary positive does not replace them.

## Existing positive and refusal lifecycle retained

The ordinary test still performs real owned PostgreSQL bootstrap, one-pending
Runner preflight, exported-snapshot backup, restore, isolated Prisma migration,
physical identity checks, decoy-CWD refusal/protection, credential nondisclosure,
synthetic Apply refusal, sealed-plan freshness and consumption, final sequence
ACL checks under both locks, ACL-drift refusal before attempt, abrupt attempted
marker recovery, report publication and no-migration skip without a new backup.
Success requires the existing positive PASS marker and a successful process exit.

The existing target/path/private-ACL/ownership/marker/reparse guards and cluster
stop verification remain. All files are regular copies. Read-only attributes
on the newly owned Git files are cleared only after those path and reparse
checks, then the owned source and databases are removed. A too-large initial
full-dependency copy was cancelled by verifying its exact owned process and
markers, stopping its cluster through unchanged lifecycle guards and removing
only that owned test root. Constructor/parser failures were also cleaned; none
was recorded as a positive PASS.

**Local PostgreSQL18.6 / Prisma CLI5.22:** full corrected ordinary lifecycle
**PASS**, process exit0, followed by verified owned database/source cleanup.
[Correction evidence](evidence/issue57-runner-ordinary-fixture-20261223.json)
records the final local result and source hashes. Original role and JSON repair
receipts remain unchanged. The final exact-head ten-job CI must validate this
corrected test together with JSON-configured v2/v1 and ordinary guards.

**Full pending #66 split-role transition remains NO-GO.** This is current-code
ordinary regression on an explicitly frozen released schema. It does not
provision or approve Production roles/policies, install a Runner, select a new
protected profile, activate a worker, change SSL, attest the current Production
process or execute a live migration. Postmigration role/ACL/profile windows,
closed capability proof and a fresh protected record/plan remain separate.

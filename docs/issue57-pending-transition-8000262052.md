# Issue57 — genuine pending outbox transition, coordinator8000262052

Draft [#71](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/71) is implemented and verified at exact HEAD `78fdc37c60e51c93bfcd63071b033481ff78b410`, based on accepted #68 `1ba52140090b20048f66ac0d65fd9655b8e42105`. Current CI passed12/12 jobs with no skipped jobs or steps. No installed Runner, protected operator profile, launcher, real sealed plan or Production state changed. The separately verified final cutover is recorded in its [own report](issue57-cutover-8000262052.md).

## Genuine lifecycle and closed execution boundary

The source begins with exact released62 schema and55 applied migrations, with only the pinned66 outbox migration pending. Exact66 migration bytes and cleanup policy SQL remain unchanged from `62a6e7b218799b1822ca856bbd44232e0f167a8a`; migration SHA256 remains `0add7f9706b800330d9fca5e04fa4fe231fc2b5392c6993e596c822814ff7138`.

The candidate executes real Preflight, exported-snapshot public backup, no-owner/no-ACL restore and exact migration simulation, sealing the complete resulting structure digest. Restored schema/policies are not represented as proof of restored identities or grants. No frozen all-applied fixture is relabelled as a pending-transition proof.

The explicit `RehearseApply -Synthetic` entry executes only on a newly owned disposable target. It validates private-root containment before environment/plan/key reads, actual loaded config scope, lifecycle, native process/PID/start time/listener, loopback endpoint, data directory and physical database identity. Source, plan, target and applicable creation defaults are checked again under both locks. The real approval phrase/reference boundary remains, and Runner alone creates the attempted marker. Ordinary Apply still refuses Synthetic execution and Synthetic plans. No generic approval or synthetic-target bypass exists.

After actual Prisma5.22 execution, the candidate verifies all56 ledger entries and equality with the sealed simulated full structure. A separate exact-migration boundary requires the expected creator/owner, empty outbox without a row-security-filtered count, no nonowner table/column grants, unchanged selected-role capabilities and the exact deny-all structure. The result is `APPLIED_SCHEMA_BOUNDARY` / `VERIFIED_SCHEMA_ONLY`, with a separate serving policy window still required. Offline Status preserves this distinction.

Only a separate synthetic transaction installs the exact reviewed cleanup policies/ACLs. A fresh persisted split-outbox configuration then passes actual Preflight `-NoMigration`. Stale pre-profile and fresh post-profile without policies/rights refuse. A conflicting policy transaction rolls back every prefix grant and preserves capability and structure digests. No history grants were widened, and Runner never provisions roles or policies automatically.

## Early creator proof and safe diagnostics

Current HEAD adds a strict read-only current-user superuser/BYPASSRLS proof before broader state, backup or simulation and again under both Apply locks before the attempted marker. Existing initial Pooler TLS/session trust gates retain their order. The creator identity and both original flags are bound into the sealed target fingerprint. Ownership, monitoring membership and pg_control access never substitute for inherent exemption. No rights are granted. A denied principal now refuses before migration instead of failing only at the post-migration FORCE-RLS count.

Focused owned PostgreSQL18.6 verification passed four creator-proof checks, with verified cleanup and zero migrations. It exercised stable canonical proof, a nonexempt table-owning principal, flag drift and restoration of the original flag. The final full CI additionally exercised a nonexempt principal before migration/attempt and actual post-Preflight creator-flag drift on the same physical target.

The current receipt schema/privacy tests passed22 checks without DB access, including an actual-shaped successful after7 receipt, disabled CLI proof, invalid/unknown fields and fixed worker phase/class enums. New callback summaries print only fixed enums, counts and booleans. Raw streams stay private. Unknown or malformed receipts fail closed. Schema-applied, fresh post-profile and conflict-rollback flags are independent of overall callback outcome.

## Measured current CI

At exact `78fdc37c60e51c93bfcd63071b033481ff78b410`, [transition CI](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51405571267) passed2/2 jobs:40 checks each on PostgreSQL17.12/18.7, including the new creator negatives, with verified cleanup. [Ordinary matrix CI](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51405571405) passed10/10 jobs. Root read actual logs:65 v2 checks on each of four PostgreSQL versions,30 v1 checks, the full frozen/current Runner78 fixture and cleanup. No jobs or steps were skipped.

The ordinary frozen fixture retains its intended NO-GO for the non-opt-in outbox audit path. It has not been relabelled as evidence for this new reviewed lifecycle.

## Separate cutover evidence and limitations

Earlier [Draft #72](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/72) candidate `468e7eeeec239d140ebb407e0e744f30c0d18b4d` contained Runner78 plus staged callbacks. Root measured both combined PostgreSQL17/18 CI runs: all40 Runner checks and four before-cutover checks passed; six after-cutover checks passed, then queue recovery refused. Children were zero, admission paused, and cleanup verified. This remains a historical refusal. The final candidate `bc68188da458f1eb55cfa30ce7af8c9795e0ac81` separately passed the full40+4+7 path on both versions; see its dedicated cutover report and evidence.

Historical source `ed57b9818a6821f5d45c51d2c51467c2132e4c69` had12/12 green CI jobs with38 transition checks per PostgreSQL17.12/18.7 job; those results are distinct from current78. Earlier local standalone36 checks passed on PostgreSQL18.6 at runtime-equivalent `efcc19acbac5b399ce9985643793f324bb74e16e`. Earlier combined local runs completed38 Runner checks but refused first at an isolated CLI dependency fixture and later lost their after receipt through an unobserved child rejection. Those failures remain historical refusals; neither is represented as a cutover PASS. Fixture binding and bounded diagnostic handling were corrected in the dependent cutover candidate.

Only isolated artificial data and private local test files were used. No Production database queries, storage-provider operations/log reads, Production secrets, installed-profile changes, live migrations/roles/grants, deployment, merge, SSL, MCP, Stripe, R2 or Preview operations occurred. GitHub CI logs were inspected. Auto-deployment is disabled for this branch; Dublin and existing exclusions are preserved. The new CI workflow targets the exact #68 dependency branch.

The synthetic legacy actor is an explicitly labelled owner model; actual Production actor and pre-switch compatibility remain UNKNOWN. Route authentication is stubbed for these SQL/handler tests. Provider execution is a local stub, and no exactly-once or cross-machine key-recovery claim is made. The later cutover continuation must retain these limitations even after passing. Production release and installation remain separate owner decisions.

The accompanying public evidence JSON contains only public source SHAs, versions, measured counts/statuses, cleanup flags and limitations. Raw synthetic receipts remain local.

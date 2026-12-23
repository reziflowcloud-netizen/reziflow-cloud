# Issue57 — least-privilege replacement decision packet

> Historical design/rehearsal scope at exact#73. The subsequently authorized
> preparation and current remaining gates are recorded in the
> [8005540488 packet](issue57-preparation-8005540488.md). Earlier claims below
> describe their original batch; no live approval is added.

Authority: coordinator8000262052. **Design and isolated rehearsal only.** The
present#62 actor/input remain UNKNOWN. No live credential selection, substitution,
probe, installation, provider/R2 access or Production operation is approved here.
Earlier records remain at their exact source; this packet does not rewrite them.

## Selected source and evidence

| Component | Exact selected source / role |
| --- | --- |
| Released CRM#62 | `672f3cb2301c27ab1a4963cf912dd6378a14a4a0`; 55 migrations; old actor UNKNOWN |
| Atomic#66 | `62a6e7b218799b1822ca856bbd44232e0f167a8a`; fixed atomic handlers, worker, additive outbox |
| Integrated#67 | `812926a1b824af911001862da2efdb7d9a782fb1`; accepted23/23, PG17/18 CI2/2 |
| Runner#68 | `1ba52140090b20048f66ac0d65fd9655b8e42105`; accepted closed contracts/JSON/frozen ordinary regression, CI10/10 |
| Full pending transition#71 | `78fdc37c60e51c93bfcd63071b033481ff78b410`; CI12/12,40 transition checks each PG17.12/18.7; [measured Runner evidence](issue57-pending-transition-8000262052.md) |
| Staged cutover / retained artifact#72 | `bc68188da458f1eb55cfa30ce7af8c9795e0ac81`; CI2/2,40 Runner +4 before +7 after each PG17.12/18.7; [full evidence](issue57-cutover-8000262052.md) |
| Analytics#64 / MCP#65 | `13cf12758b291990714907521163209ecad86cb5` / `a3e3e18f22acf1a266d6d43eb1bc6b58a3e7b324`; Draft, OFF/unwired |
| Composition#70 | `a687657fe215cf59e17c211d24ab6fe43b8a66c4`; accepted10/10, proof-only NEVER MERGE/DEPLOY; [exact schema delta](issue57-composition70-review-20261223.md) |

Only the exact#66 migration is selected: raw SHA256
`0add7f9706b800330d9fca5e04fa4fe231fc2b5392c6993e596c822814ff7138`.
No historical repair or alternative migration is bundled. Prior#58/#69 records
are retained. The last accepted installed Runner record is7e6; this batch did
not inspect or change that installation, protected profiles or sealed plans.

## Privileges and the serving boundary

| Identity | Designed authority | Explicit exclusions |
| --- | --- | --- |
| Separate maintenance owner | Exact reviewed schema operation, backup/restore and metadata proof in its named window; inherently unfiltered FORCE-RLS visibility for the exact66 postcheck | Never an application/worker substitute; do not grant new bypass rights to make a test pass |
| New CRM runtime | 49-table CRUD; three direct SELECT/INSERT-only history tables;21 sequence USAGE; identity-bound runtime31 policies; outbox INSERT only after separate provisioning | No admin/BYPASSRLS, memberships, ownership, schema/database CREATE, DDL/TRUNCATE, ledger or direct history UPDATE/DELETE |
| Analytics reader | Exact#65 SQL:31 SELECT columns across7 tables, reader7 policies | No whole-table SELECT, sensitive/new columns, writes, sequences, outbox or ledger |
| Cleanup worker | Outbox SELECT and exactly8 state/lease/retry/payload UPDATE columns | No CRM/history/ledger/sequence/schema access, enqueue/delete or key movement |

Runtime/reader/worker are distinct restricted logins with NOINHERIT, no admin
flags, memberships or ownership. Shared runtime RLS is identity-bound, not
per-tenant authorization; application organization predicates remain mandatory.
No existing administrative LOCAL credential is approved by these synthetic results.

## Phase order — no new-role / old-app circle

1. Prepare separately retained atomic-compatible candidate **and rollback**
   artifacts before the live window; retain all#62/demo/CaseStatus guards. Record
   exact source/build and private input/target bindings. Current#62 identity is
   not inferred from a new build, local driver or test owner.
2. Select an approved bounded downtime/request-drain mechanism before any live
   change. Stop/drain old#62 serving and keep worker paused before changing role/
   RLS assumptions. **Never connect#62 to the restricted runtime.** The rehearsal's
   legacy owner is artificial and does not approve any Production actor.
3. In the approved database window, stage the explicitly selected new inactive
   identities and exact pre-profile policies/ACL in their own owner transaction;
   these are not silently part of schema55 or performed by the Runner. Capture the
   original privilege/RLS before-image privately first. Old#62 remains drained.
   Inactive means unattached to serving applications/workers; the separately
   approved operator proof still requires the contract's LOGIN/CONNECT rights.
   A NOLOGIN identity cannot satisfy actual-session validation.
   Use a fresh private pre-profile/source record to prove those identities and
   target on schema55. Preflight must retain the exact56-file source
   chain with only pinned#66 pending, real backup/restore/simulation, source/ledger/
   physical/TLS/lock/ACL checks and the separate approval boundary.
   Prove the selected migration creator already has unfiltered visibility
   (`rolsuper` or `rolbypassrls`); metadata access or table ownership alone is
   insufficient under FORCE RLS. Stop before Apply if this proof is missing.
4. Apply only that exact migration within the separately approved operation.
   Table-present without grants is a **non-serving migration boundary**, not an
   accepted runtime stage. A stale pre-profile must refuse; do not auto-promote a
   profile, install grants or claim full readiness from a ledger success.
5. Execute the exact selected owner policy/ACL SQL **separately and transactionally**
   with ON_ERROR_STOP. Conflicts roll back the whole batch; no automatic policy
   DROP/replace, history grants or broadening. Create a fresh post-profile/record;
   verify actual physical target, complete capabilities and structure before serving.
6. Promote only the reviewed atomic#66-compatible artifact with its approved new
   protected runtime input. C1 health must attest that future process and actual
   shared client; no retrospective#62 proof. Keep cleanup paused until storage/key/
   worker custody checks are accepted. MCP remains OFF.

## Custody and recovery at each phase

Private records must bind target/role equality, source/build/artifact, parameter
diff, key identifiers and backup fingerprints without exposing values in GitHub.
The future target record must identify the approved LegalHub CRM organization/
project (neither Kitchen nor the private MCP store), endpoint/mode and strict
CA/hostname policy, physical cluster/database binding, actual maintenance session
and selected restricted identities, migration ledger and closed structure/
capability digests. A local driver or a newly built process cannot attest the
old#62 process. Pooler/backend TLS and E1 remain separate unresolved checks.
Capture a recoverable authoritative value for each future build input before
changing write-only settings. Use separately approved encrypted recovery custody
with an independent recovery secret; current-user DPAPI alone does not survive
loss of the computer. Existing encrypted-Drive custody is an available method,
not approval to read/upload or extend its contents in this batch.

Before any privilege/RLS change: abort on drift and preserve old serving
configuration until the explicit drain window. Once pre-role staging changes
the rights, do not restart#62 on an assumption about its UNKNOWN actor; retain
the before-image and require a separately reviewed compatible recovery decision
if preflight fails. After schema-only apply: keep serving/worker stopped,
preserve the additive table and backups, diagnose failure without auto-retry or
automatic reverse migration. After policies or new-role activation: rollback only
to an independently retained atomic#66-compatible artifact on the proven post
rights/input. **#62 is unsafe there**, as accepted evidence reproduces partial
Client deletion. Never widen grants or restore an administrator just to run it.

Public no-owner/no-ACL restore proves structure/data, not roles, grants, private
store or keys. A restored cluster needs new physical proof and a fresh profile/
plan; old target-bound plans must not be reused. Pause/drain the worker before
queue/key recovery, retain ciphertext and immutable key custody, and verify
wrong-key/binding refusal before restarting. Delivery is at least once; completed
external deletion cannot be undone by DB/app rollback. After an immutable app
rollback, freeze subsequent builds until authoritative prior input or a separately
reviewed replacement is restored. Rebuilding an old SHA captures current settings.

## Minimum future approvals — templates, not authorization

1. **Preparation window:** exact source installation/read-only target proof,
   recoverable input/key custody, backup plan and a verified stop/drain mechanism.
2. **Named database window:** explicit transactional inactive-role/pre-profile
   staging while#62 is drained, real preflight and review of its sealed plan,
   migration Apply with the separate reference/phrase, then the explicitly listed
   **separate** post-policy transaction and fresh post-profile checks. Scope each
   operation/target/source beforehand; the initial window approval does not bypass
   the real Apply approval boundary. Stop on mismatch; no auto-provisioning.
3. **Application/C1 window:** exact protected artifact/input promotion, health method
   and atomic-compatible retained rollback target. Do not activate worker/MCP here.
4. **Storage trial window:** bounded artificial-file rehearsal using only a named
   existing test resource, isolated synthetic queue and test credentials. This
   permits one explicitly bounded test batch, not a Production worker schedule.
   No paid resources without a separate cost decision. Actual Production worker
   enablement remains a later concrete approval after storage/key/queue coverage.

Proposed first actual-storage trial: one **30-minute** window and **one artificial
object <=64 KiB** in exactly one selected existing free test resource/provider,
with a fixed synthetic ID/prefix/app folder and two artificial CRM organizations.
One manual worker batch, no recurring schedule. Verify enqueue-only behavior,
tenant/path refusal before any provider request, post-commit delivery and a bounded
missing-object retry if separately listed in the approval. The callback suite
already tests synthetic local/stub isolation; it does not verify a real provider.
Other adapters (Cloudinary/Dropbox/local) remain unverified until individually
scoped trials. Stop on any wrong binding, credential-scope mismatch or unexpected
request. No client copies, current CRM credentials or Production storage.

A single-provider trial is not sufficient to enable an unrestricted Production
batch: the current worker selects eligible jobs across the queue. Before any
live enablement, prove the exact tenant/job/credential scope and readiness of every
configured target kind, or keep it paused pending a separately reviewed bounded
execution mechanism. Do not silently add an unimplemented per-tenant filter or
send existing queued jobs to the test resource.

Before that trial, name the operator, exact allowlisted IDs/prefix, test-only
credentials, expiry and cleanup owner. Use the narrowest existing provider test
permissions; if adequate isolation is unavailable, stop and request a different
resource rather than borrowing a broad Production key. Pause new batches and drain
in-flight work before queue backup/recovery. The timeout does not cancel external
operations; do not promise exactly-once delivery. Restore the same cleanup key for
pending ciphertext; the current single-key format does not authorize rotation
while jobs remain. Do not run the trial before separate authorization. Current
tests use only local stubs/files. Cleanup keys and CRM build inputs have separate
purpose/custody from MCP keys; same-machine DPAPI proof is not off-machine recovery.

E1/SSL Enforcement remains unresolved and separate: original historical origins
remain UNKNOWN, R2 is closed without retries, and observed Pooler backendTLS=false
is not erased. MCP pilot/client consent and catalog publication are separate later
decisions. No real data/model transfer, automatic refresh or privacy relaxation.
PR#30 and backlog remain preserved; no automatic release or live action follows CI.

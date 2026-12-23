# Issue57 — completed preparation and remaining release decisions

> Historical#74 preparation result. The subsequent owner-approved combined batch,
> off-machine copy verification and current remaining decisions are in the
> [8007081222 packet](issue57-preparation-8007081222.md). Original receipts/results
> below retain their original scope; no live approval is added.

Authority: [coordinator8005540488](https://github.com/reziflowcloud-netizen/reziflow-cloud/issues/57#issuecomment-8005540488), explicitly approved by the owner. **Preparation completed within scope; live cutover remains NO-GO.** No automatic progression to a database or application window. This updates the historical [#73 decision](issue57-decision-8000262052.md), retaining its phase/least-privilege/recovery contracts.

## Decision at a glance

| Workstream | Observed | Unavailable or pending |
| --- | --- | --- |
| Exact#71 side-by-side installation | PASS, protected, inactive; source/dependencies/ACL/startup verified | No activation, target profile, sealed-plan transfer or live lifecycle |
| Correct target / bounded technical read | PASS, existing operator, strict Direct libpq TLS1.3,55-ledger provenance accepted | Current#62 app actor/input UNKNOWN; full structure/ACL/backup proof not performed |
| New cleanup key custody | Inactive; DPAPI and independent portable-format local recovery PASS; owner confirms paper secret | Off-machine copy/actual second-host restore NOT DONE; no upload authorized here |
| Exact#66 local candidate and compatible fallback | Two independent Windows builds/packages PASS | Not immutable Linux/Vercel deployments or actual captured-input recovery |
| All-ingress/jobs stop/drain/resume | Source/configuration inventory and ordered method prepared | Universal gate, bypass coverage, active producers and actual drain unverified |
| Existing free isolated storage | Adapter review and bounded trial proposal prepared | No eligible existing free isolated resource established; no provider test |
| E1/SSL / Pooler | Existing evidence preserved; Direct technical-session TLS verified separately | Pooler backendTLS=false and historical-origin UNKNOWN not resolved; no toggle |

No active Runner, launcher, sealed record, Production application/database, role/grant/policy, environment, deployment, schedule or SSL setting changed. No client records, historical audit, R1/R2 retry, worker, storage execution, Stripe, paid resource or MCP activation. MCP stays OFF;#30/backlog preserved.

## Exact source and accepted CI

| Component | Exact source / evidence |
| --- | --- |
| Released CRM#62 | `672f3cb2301c27ab1a4963cf912dd6378a14a4a0`; current read-only provider metadata READY/alias match, runtime unprobed |
| Atomic application#66 | `62a6e7b218799b1822ca856bbd44232e0f167a8a`; unchanged application/schema/worker inputs in both local packages |
| Installed active Runner | `7e6ba826f01cb962a8f490ce48d4f278645a1d9e`; selection preserved |
| New inactive Runner#71 | `78fdc37c60e51c93bfcd63071b033481ff78b410`; [ordinary CI10/10](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51405571405) + [transition CI2/2](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51405571267), accepted tests reused; current runs remain successful |
| Accepted cutover#72 | `bc68188da458f1eb55cfa30ce7af8c9795e0ac81`; [CI2/2](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51413419511),40 Runner+4 before+7 after each PG17.12/18.7; unchanged and reused |
| Prior decision#73 | `8be3532b5104e859d131edc5c6e6ae652c776c48`; parent of this documentation-only preparation update |

#70 remains proof-only NEVER MERGE/DEPLOY. Preserve#62 demo and CaseStatus guards. Analytics#64/MCP#65 remain separate Draft/OFF; no chat, model calls, API-key settings, privacy refresh or catalog publication is included.

## 1. Inactive installation completed

[Installation report](issue57-side-by-side-8005540488.md), [sanitized receipt](evidence/issue57-side-by-side-8005540488.json).

The independent detached source verifies932 tracked files, all14 Runner files and56 migration sources. Six locked cached packages passed SHA512 archive verification;194 dependency files include two separately pinned Windows engines. Closed ACL/non-reparse checks passed1509 entries. Eight offline persisted-profile cases passed across Windows PowerShell/PowerShell7; both also refused string-valued v2 versions. Existing15 launcher/technical-selection hashes and active7e6 source stayed unchanged. Candidate DB/lifecycle connections were zero. Profiles used for this startup were fresh artificial inputs, not Production credentials.

No old sealed-plan contents were opened or copied. Item2 separately inspected the fixed existing operator profile for its permitted technical session; the installation component did not attach or mutate it. The inactive installation is not an application release or operational approval.

## 2. Target/configuration baseline observed

[Technical report](issue57-target-metadata-8005540488.md). Correct LegalHub organization/project was privately verified before the read; Kitchen and the private MCP project were excluded. Existing dashboard access, fixed operator profile and exact Direct hostname matched. The mismatched Supabase connector was not used for a database read.

One bounded, explicitly read-only, strict `verify-full` libpq session returned only technical catalog/own-session TLS/migration metadata. PostgreSQL17.6; public53 tables,32 RLS-enabled,0 FORCE-RLS,7 policies,1 routine/0 SECURITY DEFINER; outbox absent, private analytics schemas0. The operator has inherent unfiltered FORCE-RLS visibility, public CREATE and some write authority on53 tables; eight nonowner default table-ACL entries were counted. This is **operator classification, not the current#62 application actor**, not permission to use an administrator as runtime, and not an exact closed privilege/structure check.

The captured ledger passed exact#71's unchanged offline provenance rules:55 applied,0 failed, only pinned#66 outbox pending in the56-file candidate. Three safe newline variants and the pre-existing explicitly pinned historical mixed-EOL migration explain the initial generic byte differences. No new exception, source/ledger repair or second SQL connection followed. This was not Preflight or schema-drift verification.

Provider metadata independently confirms released#62 READY and the CRM alias. It does not expose actual app identity, authoritative recoverable build inputs, old origins or runtime health. Alias inventory is partial; SSO excludes custom domains. Declared deployment region is `dub1`; project defaults report `iad1`/Fluid300 seconds, which do not prove actual per-function bounds. Nondecrypted notification flags are true; sensitive QStash/cron/database values remain UNKNOWN. No secret-valued getter/app process/log/activity snapshot was used.

## 3. Custody completed locally, not off-machine

[Custody report](issue57-custody-8005540488.md). New cleanup material is purpose-separated from MCP, inactive and unattached. Closed owner/ACL checks, DPAPI backup restore/equality in a separate process and temporary cleanup passed. Fourteen artificial operator/format/refusal cases also passed. Existing MCP keys, archives and settings were not opened, rotated or modified.

The owner completed hidden entry of a new recovery secret and confirmed paper custody separately. Root verified the actual `CLEANUP_PORTABLE_LOCAL_RECOVERY_PASS` receipt: independent encrypted age format, fresh-process source equality and source-free restore/resealing PASS; temporary copies removed. The runtime receipt was preserved unchanged and the paper statement recorded separately. No plaintext key/passphrase file or chat/log value was created. Do not replay key generation/export just to check status.

The archive and pinned public recovery tools/bootstrap remain protected **on this computer only**. Off-machine archive custody and a real second-host drill remain NOT DONE; no Drive upload or private-file transfer occurred. Future approved transfer must carry only the encrypted cleanup archive and verified recovery kit, keep the paper secret separate, verify the downloaded ciphertext and independently test source-free restoration. Prior MCP Drive recovery does not prove this new cleanup archive's off-machine recovery.

## 4. Local builds, drain design and storage proposal

[Full report](issue57-build-drain-8005540488.md), [sanitized local manifests](evidence/issue57-local-builds-8005540488.json).

Two independently extracted exact#66 trees passed locked offline install, Prisma5.22 generation and default Next16.5.3 builds on Node24.14 Windowsx64. Each preserves579 compiler/source inputs and packages3950 regular files, approved CA, static/public assets and a Windows query engine. Both have the same170 route keys and independent artifact/build-ID hashes. No runtime env files or final links; no app server/worker was started. Managed build processes exited. These are local Windows artifacts; they do not prove retained Vercel deployments, Linux compatibility or captured real input. Accepted#72 restricted-role/recovery evidence remains separate.

Source has no universal maintenance/quiescence gate. **GET internal notifications can write/send**, and auth/webhook/internal middleware exclusions must be covered. Source includes QStash schedules/retries/continuations, manual GitHub dispatch, foreground schedulers and direct/operator writers. The old setup/rollout scripts change cadence/upsert/resume; they are not safe pause-only commands. No producer was paused or queried for current activity.

Official [project pause](https://vercel.com/docs/rest-api/projects/pause-a-project) blocks active Production and automatic custom alias assignment; it is not proof of every old preview/direct origin or termination of in-flight work. The proposed sequence gates **all methods/paths/origins and bypasses**, separately pauses exact queues/schedules/manual writers, drains admitted work and external outcomes, then enters#73's phase-separated database window. Do not infer quiescence from a60/120/300-second wait or a lease expiry. Actual coverage/bounds and owner acceptance of upstream retry/possible loss must be established before downtime approval. Resume only the proven atomic-compatible artifact/input and previously approved producer states; cleanup/MCP remain OFF.

No suitable existing free isolated Cloudinary/Dropbox/local resource is established by allowed records. Prefix/env presence is insufficient; Google Drive is custody, not a cleanup adapter. No storage files/accounts/test endpoints were accessed. Proposed later trial: one named existing free resource, one operator,30 minutes, one1-KiB artificial object (hard maximum64KiB), fixed synthetic prefix/object, two artificial organizations and an isolated queue containing only that job; one manual batch, no recurrence. Verify resource/account and narrow test access first. Stop/drain and revoke temporary test access afterward. Cloudinary account is not sealed in payload; Dropbox scope and persistent local shared-store identity remain separate requirements. One adapter trial cannot enable an unrestricted whole-queue Production worker.

## Smallest next executable step and decisions

**Next step is another specifically bounded preparation, not Apply or downtime:** complete an exact ingress/producer/control matrix and independently retained platform artifact/input recovery design. A proposed metadata-only scope is at most one100-entry alias page plus the five already identified domain/control records, no request/log/activity body, no app process or secret value. If partial or controls cannot cover old direct origins/bypasses, record UNKNOWN and prepare a reviewed control change offline; do not pause Production to discover its coverage. Active QStash/provider states need separately permitted metadata access without decrypting credentials. In parallel, privately name one eligible existing free isolated storage resource; if none is known, retain the storage gate. No resource creation is implicit.

The remaining explicit decisions, in dependency order:

1. **Preparation extension:** approve the exact missing metadata/control scope, immutable platform candidate/fallback/input retention method and, separately, any encrypted off-machine cleanup custody/second-host drill. Choose a real storage resource or keep worker OFF. No paid resource is needed or proposed by this packet.
2. **Runner activation only when a future operator/profile is selected:** name exact71 and the fresh protected profile/target, preserve old selection and before-image. No old sealed-plan reuse. Activation is not permission for Preflight/Apply.
3. **Downtime/database window only after preparation gates close:** name duration/operator, proven all-ingress and producer stop/drain/resume, target/creator, recoverable before-images, backup capacity and phase-specific abort plan. Explicitly approve separate transactional inactive-role/pre-profile staging; genuine Preflight/backup/restore/simulation and review; **a separate exact sealed-plan Apply reference/phrase**; then separate exact transactional policies/ACL and fresh post-profile checks. No grants hidden in installation or schema-only success.
4. **Application/C1 window:** approve the exact immutable atomic-compatible artifact and recoverable runtime input, actual shared-client health proof and equally compatible retained fallback. Keep cleanup/MCP OFF. Do not restart#62 under restricted/post-schema assumptions.
5. **Storage/worker, E1/SSL and MCP/pilot are later separate decisions:** the bounded artificial storage trial is not Production worker enablement; Direct TLS PASS is not Pooler/E1 PASS; pilot requires explicit organization consent and unchanged k=5/suppression. No automatic release from CI or this packet.

No live window duration can be responsibly promised until actual ingress/drain bounds and before-images are verified. The30-minute storage proposal is a test limit, not an accepted CRM downtime duration.

## Phase-specific recovery

- **Now:** no active selection changed; previous7e6 remains available. Preserve inactive installation/archive/manifests; no rollback execution is needed.
- **Before live rights changes:** abort on mismatch; retain original serving configuration only when its immutable artifact and authoritative input are actually recoverable. Unknown#62 identity is not repaired by inference.
- **After pre-role staging:** keep#62 drained; use the approved before-image/recovery decision if any gate refuses. Do not widen grants or restart an unknown old actor.
- **After schema-only Apply:** stay non-serving, keep additive outbox and backups, diagnose without automatic repeat/reverse migration. Table presence is not accepted runtime rights.
- **After policy/runtime cutover:** use retained atomic#66-compatible artifact with verified post-profile/input. Old#62's accepted partial-deletion reproduction makes it unsafe as this fallback. Preserve history restrictions.
- **Queue/key/host recovery:** pause/drain before restore, retain ciphertext and matching key; fresh physical target/profile/plan required on a restored cluster. DB/app rollback cannot undo completed external deletion. Public no-owner/no-ACL restore does not restore roles, grants, private store or keys. Freeze further builds after immutable rollback until authoritative input is recovered or replaced by a separately reviewed decision.

Issue57 remains open for those live gates. The authorized preparation is complete; no Production release, SSL Enforcement or role switch is approved or claimed.

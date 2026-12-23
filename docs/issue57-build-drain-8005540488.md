# Issue #57 — local build, drain design and storage proposal

Authority: [coordinator 8005540488](https://github.com/reziflowcloud-netizen/reziflow-cloud/issues/57#issuecomment-8005540488), preparation only. This report covers item 4 and reuses the accepted [decision packet at 8be3532](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/8be3532b5104e859d131edc5c6e6ae652c776c48/docs/issue57-decision-8000262052.md). No live window or automatic progression is authorized.

## Observed local build evidence

Two independently extracted and independently compiled application trees from exact #66 `62a6e7b218799b1822ca856bbd44232e0f167a8a` passed the unchanged `prisma generate` then default `next build` command sequence. The environment was Windows x64, Node 24.14.0, Next 16.5.3 and Prisma 5.22.0.

| Check | Candidate | Retained |
| --- | --- | --- |
| Frozen selected application/build inputs | 579 files, unchanged | 579 files, unchanged |
| Locked offline npm install, lifecycle scripts disabled | PASS | PASS |
| Explicit Prisma generation | PASS | PASS |
| Default Next build | PASS | PASS |
| Packaged standalone files, including public/static assets | 3,950 regular files | 3,950 regular files |
| Package size | 94,002,360 bytes | 94,002,349 bytes |
| Approved CA and one Windows query engine included | PASS | PASS |
| Application source, including demo/CaseStatus guards, byte-equal to #66 | PASS | PASS |
| Runtime env files in package | 0 | 0 |

All tracked TypeScript/TSX inputs are included; no such input was omitted from the selected snapshot. Both builds contain the same 170 application route keys. Source digest: `00feaf39356f2556168310dcdfcc3d7560b998a378b5125f1f002af17dfad273`.

Candidate package digest: `5b0f0300df7639f9b16f389400a799f74736c9c349a288a413f03e79f55fb9e0`. Retained package digest: `b8a60c95e4ca58e84fcffb1a6b4b60b206a9aba1a66f2c57e772de917fe17eb5`. Each package has its own file manifest and build ID. One traced Prisma directory link per package was materialized only after its resolved target was proved inside that package's corresponding owned build tree; final packages contain ordinary files/directories and no links to the source cache.

Install used only the existing public npm cache and the frozen lockfile. Matching existing public Prisma 5.22 Windows engine binaries were copied into the owned dependency trees, checked against their source hashes and expected schema-engine version. The existing generated client was not changed. Initial setup refusals were preserved: an owned preload-path error, then refused engine-download attempts. No download connection was opened; the engines were supplied locally instead.

Build inputs contained only synthetic values and a dead loopback database URL. JS HTTP/HTTPS/fetch and other network transports were refused. Next's compiler required local IPC; only a generated owned build-worker entry could connect to its exact loopback compiler port after proving that the listener belonged to its parent build process. No global firewall, proxy or installed launcher changed. All managed build processes exited; no application server was started and no Postgres test lifecycle, product worker, storage or deletion operation was run.

These are protected **local Windows artifacts**. They are not Linux/Vercel artifacts, actual retained immutable deployments, captured real build inputs, hosted runtime health checks, or an attestation of the current #62 process/actor. The accepted #72 `bc68188da458f1eb55cfa30ce7af8c9795e0ac81` post-schema restricted-role/retained-source evidence is reused within its original scope; full DB tests were not repeated. #70 remains proof only and was not promoted.

## Ingress and job inventory from frozen source/accepted records

| Surface | Known stop/drain requirement and limit |
| --- | --- |
| Browser, autosave, bulk, imports, uploads, exports and ordinary API requests | Gate every method and all dynamic entry points. Stopping UI navigation alone leaves old tabs and direct API calls active. |
| Public auth, conference/contact/referral forms and generic/Meta/Telegram lead/message hooks | Middleware deliberately excludes or admits these paths. Authentication, demo guards and organization flags are not a universal maintenance boundary. Upstream retry/retention guarantees are not established here. |
| Notification HTTP jobs | Both GET and POST `/api/internal/notifications` can evaluate, write and send. Source declares 60-second route duration; POST enqueues continuations. A read-only-method-only gate is insufficient. |
| QStash notifications | Source defines frequent `*/15` and daily `0 6 * * *` schedules, a serial queue, continuations, retries and 55-second request timeout. Accepted dated records describe two transition schedules and the old pilot paused; current provider state was not queried. Pause queue and selected schedules separately, preserving pending work. |
| GitHub notification fallback | Exact #66 workflow is manual-only, main/variable gated, concurrency protected with `cancel-in-progress:false`, maximum 14 minutes. The older automatic-scheduler document is historical. Prevent dispatch and wait for an admitted run; disabling future dispatch does not cancel it. |
| Meta Lead Ads | A foreground operator scheduler calls `/api/internal/meta-lead-ads`; it has a graceful signal path and 55-second caller timeout. Server work has its own bounds/120-second leases. Caller abort does not attest server cancellation. The separate retention endpoint is a guarded manual operation, not a drain command. |
| Inline push and file transport | Assignment push is post-commit, with a 30-second loop budget, 8-second send timeout and 120-second leases. Upload/delete/provider work already handed off cannot be recalled by a new ingress gate. |
| Future cleanup worker | Exact #66 CLI is opt-in and one-shot; source supplies no recurring deployment. Core selects up to three eligible jobs across the whole queue. A launch flag does not stop admitted work; 5-second delivery timeout/120-second lease does not prove remote cancellation. Keep it OFF. |
| Operator/direct tools | Runner, legacy scripts, consoles, imports/backups and other hosts require an operator stop commitment. Accepted local inventory and unresolved historical origins do not prove complete coverage or current inactivity. No fresh activity snapshot was taken. |

Five source routes declare duration limits; this is not a bound for every platform function. Resolve actual deployment/default durations, background behavior, all aliases/direct deployment domains and protection-bypass coverage from the separately authorized configuration review. No universal maintenance/quiescence control or dedicated current-process C1 health endpoint is implemented by this source review; token/pilot diagnostics are not substitutes and were not invoked.

Separately authorized read-only configuration results supplied by the coordinator:

- Correct repository/source #62 is READY and the CRM alias points to that deployment; no runtime/app probe was made.
- Alias inventory returned 20 entries with further pagination, and five project domains. This is a partial inventory, not all-ingress proof.
- SSO protection is `all_except_custom_domains`; password protection and trusted-IP protection are false. Custom-domain admission is not closed by that SSO setting.
- Project defaults report Fluid Compute, 300 seconds and region `iad1`; the selected deployment metadata declares `dub1`, matching #66's requested region. This is declared deployment metadata, not an actual function/backend probe. Effective per-function bounds/backend location remain unverified.
- Production-scoped non-secret configuration records show notifications/events true. QStash/cron sensitive settings are present; their values and actual captured runtime state remain UNKNOWN and were not decrypted.
- Official project-pause scope covers active Production and automatic custom-alias assignment; it does not establish coverage of every older preview/direct URL or termination of in-flight work. No pause was applied.

The separate technical DB read verified strict TLS 1.3/verify-full and an inherently unfiltered operator classification on the selected target. It read no business rows or activity snapshot and made no write. This does not identify or attest the #62 application actor and does not select a migration credential. The current #62 actor remains UNKNOWN.

Separate custody preparation reported PASS for the portable archive format and local fresh-process/source-free recovery of new inactive purpose-separated material; the owner attested the paper recovery secret. No upload or second-host test occurred. Off-machine/second-host recovery remains unverified; this does not negate the completed local portable-format check.

## Proposed future stop/drain/resume sequence — not executed

1. Freeze the exact target, immutable candidate/compatible fallback, independently recoverable input and key records, current producer/schedule states, operator ownership and rollback before-image. The current #62 actor/input remains UNKNOWN unless separately proved; do not infer it from this build.
2. Select and verify a reversible platform-level gate covering **all methods, public/internal paths, aliases and direct deployment origins**, including automation bypasses. Source has no switch that supplies this coverage. If existing provider controls cannot prove it, a reviewed control is still needed before requesting downtime. Do not use database credential/role changes, organization disabling or broken connections as a substitute.
3. In the separately approved window, pause the exact QStash queue and active schedule IDs from the private before-image; prevent GitHub/manual dispatch; stop the named foreground scheduler and manual/direct writers. Do not run setup/rollout scripts wholesale: they upsert schedules/change cadence and can resume work. Do not purge queues, reset checkpoints or activate the old pilot.
4. Close new ingress and wait for admitted functions, scheduler batches, leases and external outcomes to be known. Use actual platform bounds and source-specific limits; neither 60 nor 120 seconds alone proves quiescence. Unknown outcomes remain stopped. Current source-only preparation does not attest that Production is drained. Intentionally paused intake needs an explicit owner decision about upstream retry/possible loss; no buffering service is invented here.
5. Follow #73's separately authorized database stages while serving and cleanup stay stopped. Neither pre-role staging nor schema-only/table-without-grants is a serving state. Never connect #62 to restricted runtime rights; do not widen history grants to recover it.
6. Resume only the selected atomic-compatible artifact/input after fresh target/profile and actual process health acceptance. Restore ingress and only previously approved active producers, preserving checkpoints/dedupe and the old pilot's paused state. Cleanup/MCP remain OFF; their later activation is separate.
7. Before rights change, recovery may retain the original serving configuration only when its immutable artifact/input is established. After rights/schema stages, use the independently retained atomic-compatible path and a reviewed phase-specific decision. No automatic reverse migration, administrator substitution or restart of #62 under new rights. Completed external deletion cannot be undone by DB/app rollback.

Actual all-ingress gate availability, bypass coverage, active producers, global in-flight state, resolved function bounds and real platform fallback/input custody remain pending independently observed evidence and future window approval. No pause, resume, schedule, environment or deployment change occurred here.

## Existing free storage suitability and bounded proposal

**No suitable existing isolated free test resource is established by the allowed records.** Cloudinary, Dropbox and local adapters exist in source; package/env presence does not prove free billing, dedicated test isolation or effective credential scope. Google Drive is the approved custody destination, not a #66 cleanup adapter. No storage files, provider account contents or test endpoints were accessed.

| Adapter | Remaining evidence |
| --- | --- |
| Cloudinary | Existing dedicated test account/product environment, no customer objects, free/current entitlement and effective test credential scope. A folder prefix alone is insufficient. Payload binds target ID/type/authentication, while account comes from runtime configuration; source does not seal an account identity. |
| Dropbox | Existing isolated App Folder/test resource and verified effective token scope. Root-folder text alone does not establish isolation. Current account scope is unknown. |
| Local | A named existing absolute persistent store shared by web/worker with the expected identity marker. Source enforces this binding; a checkout, temporary directory or Vercel ephemeral filesystem is not persistence proof. No existing store was inspected. |

The smallest later trial is one selected existing resource/provider, one named operator/cleanup owner, **30 minutes**, one **1 KiB artificial object** (hard maximum 64 KiB), fixed synthetic prefix `legalhub-issue57-synthetic-8005540488/` and object `probe-01.txt`, plus two artificial organizations and an isolated synthetic queue containing only that job. Confirm resource identity, no existing object collision, free entitlement, narrow test credential, expiry and stop ownership privately before authorization. If no suitable existing resource is available, stop; no new service, broad Production key or resource creation is authorized by this proposal.

Authorize one manual batch only. Test enqueue-only/transaction refusal, tenant/path refusal before a provider call, committed delivery, separately listed missing-object retry and known final outcome; then stop admission, drain, remove the one test object only when its outcome is known and revoke temporary test access. Preserve ciphertext/key if outcome is unknown. Source timeout is not remote cancellation; report at-least-once delivery only.

For Cloudinary, a wrong-account precheck would require a separately reviewed operator/harness input binding; it cannot be claimed as an existing sealed worker guarantee. A single-provider trial does not enable the unrestricted whole-queue Production worker. Other adapters, real host/storage coverage, account/key/input binding and off-machine/second-host cleanup-key recovery remain separate gates. No trial or credential rotation occurred in this preparation.

The next smallest decision is to review these local manifests together with the independent target/configuration/custody results, establish the missing universal gate and immutable platform artifact/input record, and privately name one eligible existing test resource if available. None of those decisions is implicit approval for downtime, provider execution or a Production release.

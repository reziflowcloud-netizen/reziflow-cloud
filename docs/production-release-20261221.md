# Production release preparation - December21

Current report; supersedes December15 status where changed. Released remote main
remains3bfbb18f0af614d6849667308f046679eb95000e. No Production merge, deployment,
CRM migration/PREFLIGHT/APPLY, role/grant, SSL Enforcement, Vercel environment or
installed Runner change. PR30/backlog preserved. Accepted actual vendor trial and
closed historical audit were not repeated; no client records copied.

## Actual account and private project

Authenticated Dashboard confirms LegalHub org btgxrccchaawdnkvzbpo is Pro, billing
December21-January21, spend cap ON; CRM ref eojgsvgopngkmhhfdcbd. Vercel Pro stays
on the existing project. Owner approved ONE legalhub-mcp-private Micro/eu-west-1
at about $10 additional / $35 total monthly Supabase before tax/overages. This
specific cost no longer needs another approval. No other paid service permitted.

Owner created legalhub-mcp-private, ref ubxqqhveaitnsdeicjva, in that exact
organization: Micro/eu-west-1/PostgreSQL17.12. Protected local owner profile is now
saved and validated; no further password/cost action is required. Supabase
connector remains Kitchen-only, so verified Dashboard and fixed-scope private
connection were used. Data API OFF/private SSL Enforcement ON after restoration.
Locked bootstrap PASS: tables8/all FORCE RLS, policies11, roles2 NOLOGIN/no
memberships/admin, runtime no database CREATE/TEMP or CREATE in ANY schema.
Actual strict Prisma Session and Transaction Pooler cold/warm/backend TLS TRUE.
No rows loaded or CRM connection fallback. [Sanitized receipt](evidence/mcp-private-store-20261221.json).
[Private store/bootstrap/recovery details](mcp-private-store-20261221.md).

## Prepared component outcomes

| Component | Result | Remaining gate |
|---|---|---|
| Next patch | Locked16.5.3, includes published16.5.2 security fixes; local build/types/audit0/artifacts PASS | Exact-head CI and explicit #37 release authorization |
| Private keys | Fresh RSA/cookie/AEAD keys in current-user DPAPI outside Git; closed user/SYSTEM ACL, encrypted backup/recovery/purpose checks PASS; not deployed | Off-machine/custodian recovery and later Sensitive installation |
| Private recovery | Actual provider empty-baseline physical restore PASS; locked bootstrap reapplied. Live empty cloud private dump->fresh local exact schema and protected backup recovery PASS. Separate nonempty synthetic pins2/OFF/revoke/purge/RLS proof PASS | Post-bootstrap provider snapshot before pilot; external key/pin custody. Initial physical snapshot predates private schema and proves no nonempty grant recovery |
| Analytics | Immutable dated v2/k5/joint suppression unchanged; no on-call publication or silent rebuild | Named owner's reviewed initial release/pins; regular refresh remains review-only |
| MCP | Same-origin canonical adapter, permissions/PKCE/resource/revoke; actual private cloud store isolated, empty and service roles NOLOGIN, integration OFF | Approved Sensitive installation/login activation, protected manifest/keys, staging ingress/log/trust and explicit pilot consent |
| Atomic deletion | Actual restricted PostgreSQL12/12; rollback/history/isolation retained; local cleanup now binds original store | Approved exact migration/key/operating worker and actual provider/filesystem rehearsal |
| CRM roles | Observed32-table RLS fixture, exact31 runtime+7 reader policies, existing grants, no BYPASSRLS/PUBLIC privileges | Coherent approved protected profiles/identities/41-policy+grant window; actual candidate credential attestation |
| Runner | Exact outbox hash,41-policy restore closure, role-OID/capability sealing; existing17/18/cross-version suite preserved | Pinned package/profile installation and authorized operator run; new-sequence split-role migrations still STOP |
| TLS | Accepted CRM strict Direct/Pooler evidence retained. NEW private Enforcement ON: actual Prisma5.22 Session5432/Transaction6543 strict CA/hostname, cold/warm/recycle and backend TLS TRUE; Node certificate negatives PASS | Deployed CRM Sensitive client inventory/trust and separately approved CRM client config/Enforcement windows; new private Direct unavailable, no false claim |
| Nano to Micro | Actual Dashboard confirms both rates0.01344/hour; no compute increase | Separate approved downtime/recovery window; no resize performed |

The December15 unpublished-patch blocker is CLOSED: official security fixes are
published; stable16.5.3 is used rather than stopping at16.5.2. No exploits/probes
against Production were used. Default .next build output stays outside public;
actual deployment traces exclude private files. Existing handler/layout auth and
CSRF/tenant protections remain; middleware is not the sole security boundary.

The new outbox fix prevents a worker on another checkout from acknowledging an
undeleted local file just because it is absent there. Explicit root+storage ID+
marker are validated; jobs retain retries on mismatch. The marker is operator
configuration, not proof by itself: actual shared storage needs an original-store
synthetic file/restart rehearsal. No shared persistent store means local cleanup
refuses; do not silently change storage/retention. Cloudinary/Dropbox scope and
direct-history SI/parent cascades are unchanged. No grants widened for a test.

Existing SSL evidence is not repeated unnecessarily. A patched Next version does
not reveal Vercel Sensitive URLs or prove the Pooler backend leg. CRM Enforcement
cannot be enabled merely to close a preparation checkbox. The authorized new
private strict-CA/Pooler/both-leg/recycle rehearsal now PASSES. Transaction mode
requires pgbouncer=true; Session is used for logical backup. Complete deployed
CRM client inventory and trust attestation before its toggle. No alternate
endpoint/credential or accept_invalid_certs fallback.

## Feature heads and compatibility

- #37 b29389218a85d3ccac2a60814b1beea81c4e532b: priority security baseline, no new migration.
- #34 042cc98c09ba0dde99280cec079be848c310d167: Analytics plus the same patched baseline.
- #35 e7e329598632c24697f56b2d88bc530f36b3af18: dependent on #34, same patch, locked private bootstrap/complete DDL guard, actual cloud Pooler/recovery proof.
- #36 60eeb54fdc4c9675bcc3eec3f85b047896688d35: same patch, local-storage binding and12 real PostgreSQL checks.
- #33 integrates the above for union CI and operator/docs review; its final exact head and CI are on the PR.

Analytics SQL observation now uses a separate Prisma engine from fixture writes; delayed INSERT events no longer contaminate the read-only assertion. SQL write refusal is retained and a nonempty actual SELECT log is required. Local9/9 real PostgreSQL checks PASS; no product/privacy policy change.

Required workflows run on these exact candidates; current conclusions/links are
recorded in PR bodies at completion, not copied from the old December15 heads.
No main merge or force push. #34 now includes #37 to avoid testing an obsolete
framework; #35 also merges current #34. After #34 is released, retarget #35 to
main and recheck the reduced diff/CI. Remaining #33 operator/docs diff releases
last, not as a substitute deployment for all feature branches.

## Sequential Production permissions - templates, NOT already authorized

Each block is separately selectable and limited to its scope. Before execution
verify unchanged exact HEAD/current main, gates and rollback target. A changed
feature HEAD requires renewed review; no blanket chain of automatic actions.

R1 - PRIORITY READY CANDIDATE after green CI:
"Authorize merge of #37 exact b29389218a85d3ccac2a60814b1beea81c4e532b and the normal
automatic Vercel Production deployment on the existing project. No migration,
environment/roles/SSL/MCP activation. Check no new pending migrations, current
main/release gates, /login and authenticated smoke. Record this patched deployment
as the later rollback baseline. Do not automatically revert to the vulnerable
old framework; failure freezes rollout for a reviewed operator decision."

R2 - OPERATOR PACKAGE, only after pinned #33 package review:
"Authorize installation of the pinned reviewed Maintenance Runner source and
protected profile update only. Preserve TLS/host/cluster, SQL/checksum, structure/
restore, lock, role-OID/capability and sealed-plan guards. No Production PREFLIGHT,
APPLY, migration, grants or role switch in this permission."

R3 - OUTBOX MIGRATION ONLY, CONDITIONAL - NOT GO yet:
"After the worker/provider/storage/key plan and R4 cutover are ready, authorize the ONE reviewed
20261215000100_document_cleanup_outbox additive migration from the pinned source,
through the approved Runner's fresh PREFLIGHT and exact reviewed plan/APPLY.
Migration normalized SHA256 is0add7f9706b800330d9fca5e04fa4fe231fc2b5392c6993e596c822814ff7138.
No role/grant/profile/connection change, #36 merge or web deployment is included
in R3. Retain the additive empty queue if R4 is postponed; no down migration.
No other pending migration is included."

R4 - CRM ROLE WINDOW, CONDITIONAL - NOT GO yet:
"Authorize only the reviewed49 CRUD+3 SI runtime envelope, separate seven-table
column reader and isolated enqueue/cleanup worker profile; exact38 CRM+3 outbox
policies, no migration-table app access. Coordinate current_user names with the
protected crmPolicyProfile/cleanupPolicyProfile and Runner application identity.
After R3, provision/verify the candidates without switching the OLD web process;
prepare the separate cleanup key, strict worker credentials, provider capabilities
and actual local-store proof when applicable. Prove synthetic drain/retry first.
Then authorize #36 exact60eeb54fdc4c9675bcc3eec3f85b047896688d35 merge and normal
deployment with the reviewed new runtime connection/key configuration as ONE
coherent cutover. Do not switch limited credentials into the old non-atomic
Client DELETE build. Invalidate older plans and verify actual effective
ACL/default/PUBLIC/managed privileges, raw/sequence/history/notifications/bulk
and tenant refusal under candidate login. No BYPASSRLS, ownership/memberships,
blanket grants or history-policy change. Do not combine with SSL/compute."

For R4 failure retain additive schema/jobs/keys and use the same compatible #36
atomic code while the operator reviews the recorded previous connection/profile.
Never widen grants to force PASS or automatically roll code back to unsafe DELETE.

R5 - CLIENT CONFIG then CRM SSL, CONDITIONAL - NOT GO yet:
"After deployed inventory/new-private-project synthetic both-leg/recycle proof,
authorize only the reviewed strict CA/hostname client parameter diff and its
necessary deployment first. Verify every client before separately enabling CRM
SSL Enforcement in its own window. Monitor5/15/30 minutes and reconnect/pool/
notification health. No role/compute changes or trust weakening. Freeze on error;
rollback/config/Enforcement reversal is a separate recorded operator decision."

R6 - ANALYTICS then MCP, CONDITIONAL - NOT GO yet:
"After separate private bootstrap/backup/key/staging gates, authorize #34 exact
042cc98c09ba0dde99280cec079be848c310d167 and its normal deployment. Keep initial
publication limited to the named owner's explicitly consented immutable v2/pins;
no regular refresh activation. Retarget #35 to main AFTER #34 merges, recheck
reduced diff/CI, then authorize exact e7e329598632c24697f56b2d88bc530f36b3af18
deployment with global and organization integration OFF. No real-data pilot in
this permission; owner/provider/account/sharing/retention consent is separate."

R7 - OPTIONAL CRM COMPUTE, separate from the release chain:
"Authorize only CRM project eojgsvgopngkmhhfdcbd Nano-to-Micro compute at unchanged
0.01344/hour in the reviewed downtime window, after a verified recovery point.
No disk/IOPS/version/roles/SSL/migration/deployment changes. No automatic Nano
rollback promised on Pro." See [full plan](crm-nano-micro-20261221.md).

R8 - PILOT and remaining #33 diff:
Name one organization, consenting owner, provider accounts and approved aggregate
scope/retention before enabling it. Initial dated immutable reports only; k5 and
suppression unchanged. Revoke/disable on failed gate. Review the final reduced
#33 operator/docs diff and exact CI after all feature releases; release it last.
Official catalog publication, PR30 and backlog are outside these permissions.

## Recovery and genuine remaining blockers

Contain MCP by OFF+revoke first; preserve audit, immutable pins/releases and outbox.
No automatic rollback/down migration, key reset to regain privacy eligibility or
restored-grant resurrection. Private recovery needs OFF/revoke-all/purge artifacts,
new credentials/key rotation and external pin verification before new consent.
Actual provider backups exclude custom-role passwords. Local DPAPI backup is not
off-machine recovery; an owner-approved custodian/vault rehearsal remains needed.

Project creation, local password handoff, locked bootstrap, first empty-baseline
provider restore, live private logical restore, protected backup recovery and
both-leg Pooler proof are COMPLETED. MCP stays OFF; no real records transferred.
The provider's initial physical snapshot predates bootstrap: verify a later
post-bootstrap recovery point before pilot, plus external key/pin custody.
Remaining gates: actual deployed CRM client attestation, worker/provider/original
filesystem operating proof, approved Sensitive/login installation and named
pilot consent, then explicit Production permissions above. No second billing
approval, secret in chat, new project, vendor retrial or historical audit needed.

Sources: [published Next security release](https://nextjs.org/blog/december-2026-security-release),
[stable16.5.3](https://github.com/vercel/next.js/releases/tag/v16.5.3),
[Supabase compute](https://supabase.com/docs/guides/platform/compute-and-disk),
[backup limits](https://supabase.com/docs/guides/platform/backups).

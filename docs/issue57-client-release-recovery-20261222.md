# Issue57 client configuration release and recovery boundary

Preparation only. No deployment, environment mutation, credential installation,
SSL toggle or rollback is authorized by this document. Keep MCP OFF and the
reader NOLOGIN. Reuse accepted H1; Stripe is excluded.

## Current observed baseline

Read-only provider metadata was reconciled again after H1: Production remains
READY at e1d5406fa388dfe35dba02bdfa94ad2962baa7b9, Next.js/Node24.x, existing
authentication/password protection. Project environment entries33, temporary
canary branch entries0. DATABASE_URL and DIRECT_URL remain Sensitive and
Production-only. No values were decrypted or exported. This is metadata proof,
not evidence of the URLs/options captured by the running deployment.

Privately retain the exact Production deployment identifier, source revision,
alias mapping, environment metadata IDs/scopes/types and operator observation
time before an approved change. Source SHA alone does not identify a deployment's
captured secret configuration. Do not copy deployment/account bindings here.

## Resolve the unreadable configuration before requesting the client window

The local planner proves host/encoded credentials/database/unrelated parameters
are preserved relative to its supplied input. It cannot prove that a local URL
equals a deployed Sensitive value. A copied PASS or metadata entry cannot fix
that missing provenance. Use one of these explicitly reviewed paths:

1. Reconcile an authoritative protected record of the currently installed input,
   including its target/actor binding and installation receipt. Compare the
   candidate privately and publish only the parameter diff and evidence scope.
2. If that record is unavailable, obtain explicit approval for the exact protected
   replacement profile as a client configuration release. State that the old
   Sensitive value is unavailable and that equality with it is not established.
   Independently verify the replacement's approved target, identity and strict
   connection in the authorized manner. This is not permission to rotate a
   password, change roles/hosts, borrow owner credentials or silently replace a
   different connection. The proposed profile stays inactive until that window.

In both cases review the actual selected CRM artifact, Prisma5.22 and CA bytes,
all119/116 PR59 route/trace coverage, actual CRM runtime CA location and strict
options. H1's standalone /var/task path is not a substitute. Retain all#56 demo
restrictions, Dublin placement and deployment exclusions; do not merge Draft60.
No hypothetical exact Production before/after diff is claimed while inputs are
unavailable. The client window must include an approved protected method to
attest the actual CRM process, representative synthetic workloads and pool
reconnects. Do not add a public database diagnostic endpoint.

## Recovery before and after Enforcement

Vercel environment changes affect new deployments, not the environment already
captured by an existing deployment. A rollback does not rebuild or refresh that
snapshot. A redeploy is therefore a different action from restoring an immutable
deployment. See [environment scope](https://vercel.com/docs/environment-variables/managing-environment-variables),
[captured credentials and rollback](https://vercel.com/docs/environment-variables/rotating-secrets)
and [Instant Rollback](https://vercel.com/docs/instant-rollback).

Before Enforcement, the concrete client-window request must name the exact
retained#56-compatible deployment and authorize its recovery action explicitly.
If the client release fails, freeze further releases; use only that approved
immutable target and repeat health checks. Do not assume that restoring the
deployment also restores the project's write-only environment settings for a
future build. Reconcile those settings separately before any subsequent build.
Do not delete the previous deployment or invalidate its credentials during the
client-only window. No rollback is performed during this preparation.

After Enforcement, the pre-TLS deployment is not automatically an eligible
fallback: its captured trust/options are unattested and may fail enforcement.
An application fallback must already have strict trust and be compatible with
the retained database, roles and#56 protections. Otherwise freeze and use the
separately named operator decision for recovery, including any explicitly
authorized Enforcement reversal. Never weaken CA/hostname validation, substitute
another host, expand grants or reset credentials to force recovery. No automatic
rollback or presumed authority to toggle SSL back.

## Separate decisions still outstanding

| Window | Concrete input required | Excluded operations |
| --- | --- | --- |
| Runner | Installed source/profile/launcher PASS; actual Prisma/libpq technical identity/read-only/reconnect checks PASS on approved Direct/Transaction paths; previous pair retained | No migration/PREFLIGHT/APPLY, role/grant/endpoint/SSL change implied |
| C1: client configuration | Authoritative input or explicitly approved replacement; exact CRM artifact and protected attestation method; immutable recovery target | No Enforcement, grants, compute or business-data smoke writes |
| E1: Enforcement | All used clients classified and strict-client ready; actual pre-change baseline; reconnect/mode checks and5/15/30-minute health criteria; named recovery authority | No combined migrations/roles/compute, no automatic rollback |

## Final C1 / E1 decision packet

Current authenticated driver result:4/4 driver/path combinations PASS, including
one controlled reconnect per combination. [Actual metadata report](issue57-authenticated-driver-check-20261222.md).
The exact secret-bearing replacement packet is DPAPI-sealed locally and inactive;
[public parameter-only receipt](evidence/issue57-crm-client-candidate-20261222.json).
Do not request the completed installation or bounded metadata verification again.

Frozen C1 application source is current released
e1d5406fa388dfe35dba02bdfa94ad2962baa7b9: an environment-only release, not a
merge of operator58 or canary60. Source comparison against PR59c01f536 found
src/prisma/certs/package manifests/next.config.js identical; vercel.json differs
only by that test branch's deployment exclusion, with Dublin preserved. PR59's
119/116 build/trace proof is reused in that scope, not presented as live trust.
Recheck remote main before any future window; drift invalidates this packet.

| Proposed CRM key/setting | Frozen candidate | Evidence boundary |
| --- | --- | --- |
| DATABASE_URL route/actor/password/database | Existing protected LOCAL app Transaction6543 input, unchanged by the planner | Authenticated by both drivers against prior physical/role record; equality to captured Vercel input/actor is NOT established |
| sslmode | require | Tested with installed Prisma5.22 |
| sslaccept | strict | Tested with installed Prisma5.22; accepted negative controls reused |
| sslcert | /var/task/certs/supabase-prod-ca-2021.pem | Proposed Linux path; public approved CA traced in source, actual Next CRM path still must be attested |
| pgbouncer | true | Actual existing6543 candidate probe PASS |
| Other URL values/limits | Preserve the identified local input | Diagnostic connection_limit1 and5-second pool/socket controls are NOT promoted to CRM |
| Vercel DIRECT_URL | No change proposed | Do not move maintenance credentials into the web runtime |

These are complete reviewable candidate bytes, not installed settings or an
authoritative before/after diff against Production. Exact application actor/
credential and topology review remains mandatory; successful local authentication
does not permit blind substitution of a maintenance/owner identity or broader
privileges. A replacement needs its explicit decision when the installed input
receipt remains unavailable. Do not copy secret values into chat or Git.

The latest separately authorized authenticated own-connection metadata checks
cover the installed Runner source and existing protected Direct5432 and app
Pooler6543 inputs. Their actual results belong in a separate receipt. Successful
role/identity/TLS metadata checks for those inputs do not establish which URL or
options the current Vercel deployment captured. They authorize no Vercel edit,
application release, SSL toggle, migration or business-data query. A failed gate
does not permit credential substitution, new grants or a different endpoint.

Still missing from the current deployed CRM subject: authoritative captured DB
input provenance or an explicitly approved replacement; actual Next CRM runtime
CA location/options; and closure of unknown external workloads. PR59
c01f536bd8e1de0ddb9a6bfd6af18dadc5aebb62 supplies119/116 source/build coverage,
not those live facts. Accepted H1 proves its standalone private artifact only.
Runner installation/metadata evidence is likewise not deployed CRM evidence.

Before requesting C1, assemble one protected packet with all of these fields:

- The exact selected CRM source SHA, CI/build artifact and CA identity, preserving
  #56, Dublin and the reviewed PR59 mandatory-path/trace coverage. An operator
  documentation commit or Draft60 is not the selected CRM artifact.
- Which provenance path is used: authoritative installed-input receipt, or an
  explicitly approved replacement because that receipt is unavailable. The latter
  must state that equality to the old Sensitive value is not established.
- The existing approved target and actor/credential identity verified privately;
  a nonsecret parameter-only diff against that packet's identified input. Do not
  copy an owner/private-MCP credential or another tool's URL into CRM. No password
  rotation or role/host change is included.
- Explicit Prisma5.22 settings: sslmode=require, sslaccept=strict and sslcert
  resolving to the approved CA in the ACTUAL CRM artifact. The H1 /var/task path
  remains only a proposed CRM path until that CRM packaging is verified. For the
  existing Transaction6543 route retain pgbouncer=true; preserve unrelated limits
  and parameters. libpq keeps its separate verify-full/CA policy.
- The exact pre-change immutable#56-compatible deployment, protected prior-state
  record, permitted recovery action and named operator. Include a separate plan
  to reconcile the write-only project environment after any deployment recovery.
- The approved protected method to attest that actual deployed CRM process and
  representative synthetic login/scoped/bulk/notification/pool-reconnect behavior.
  No public diagnostic endpoint or real-record smoke writes.

The packet must name how the proposed Linux CA path will be confirmed against
the actual selected CRM artifact/process. Static traces and Windows-driver PASS
are inputs to that review, not a substitute. C1 must not be marked PASS until
the actual strict-configured CRM process succeeds. This uncertainty is included
in the bounded client/recovery decision; it is not permission to weaken trust
or declare the proposed path attested in advance.

C1 remains a proposed window until its packet is complete and specifically
approved. Under that approval, record the baseline, install only its selected
client configuration/release and verify the actual process before considering
E1. On failure freeze; execute only the separately authorized exact recovery
action, then recheck health and reconcile future-build configuration. Do not
blindly rebuild the previous SHA or assume its old captured secrets were restored.

Request E1 only after C1 PASS, actual installed-client proof and closure of every
used external workload. Its packet names the CRM-only setting, current strict
deployment snapshot, unchanged roles/topology/compute, reconnect checks for each
used mode, baseline health/latency/backlog and the recovery operator/authority.
After the authorized toggle and reconnect, require actual backend TLS true,
correct role/binding and cold/warm/transaction behavior, then the documented
5/15/30-minute health checks. Keep MCP OFF and the reader NOLOGIN throughout.

If E1 fails, freeze and classify the safe error codes. A pre-C1/unattested
deployment is not an eligible post-Enforcement fallback. Use only a previously
verified strict-compatible snapshot under its explicit recovery authority, or
obtain/use the separately explicit Enforcement-reversal decision. No automatic
rollback, weaker certificate validation, fallback host, grant expansion or blind
credential replacement is authorized by this decision packet.

Client trust and complete workload inventory precede the Enforcement decision.
Backend TLS false is the recorded pre-Enforcement baseline, not a reason to
toggle early and not a fabricated PASS. Verify backend true only after an
authorized setting change and reconnect. Unknown clients or unreadable/unapproved
configuration remain blocking. No existing permission is expanded here.

Current installation outcome, initial transport refusal and subsequent network
recovery are recorded in
[the actual Runner report](issue57-runner-installed-20261222.md). Do not request
the already completed installation again. Two residual owner-input categories
and the scoped absence of an authoritative installed Vercel input receipt are
listed in [client closure](issue57-residual-client-closure-20261222.md). Current
local profiles still do not supply the missing deployed-input provenance.

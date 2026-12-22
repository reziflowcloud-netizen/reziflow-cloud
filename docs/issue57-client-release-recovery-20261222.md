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
| Runner follow-up | Offline installation/profile/launcher and auth-free Direct transport TLS PASS; separately scope actual installed-driver authentication/identity/reconnect proof. Prior package/profile retained | No DB migration/PREFLIGHT/APPLY, endpoint/credential/role/SSL change implied |
| Client configuration | Authoritative input or explicitly approved replacement; exact CRM artifact and protected attestation method; immutable recovery target | No Enforcement, grants, compute or business-data smoke writes |
| Enforcement | All used clients classified and strict-client ready; actual pre-change baseline; reconnect/mode checks and5/15/30-minute health criteria; named recovery authority | No combined migrations/roles/compute, no automatic rollback |

Client trust and complete workload inventory precede the Enforcement decision.
Backend TLS false is the recorded pre-Enforcement baseline, not a reason to
toggle early and not a fabricated PASS. Verify backend true only after an
authorized setting change and reconnect. Unknown clients or unreadable/unapproved
configuration remain blocking. No existing permission is expanded here.

Current installation outcome and bounded TCP-only failure are recorded in
[the actual Runner report](issue57-runner-installed-20261222.md). Do not request
the already completed installation again. Two residual owner-input categories
and the scoped absence of an authoritative installed Vercel input receipt are
listed in [client closure](issue57-residual-client-closure-20261222.md). Current
local profiles still do not supply the missing deployed-input provenance.

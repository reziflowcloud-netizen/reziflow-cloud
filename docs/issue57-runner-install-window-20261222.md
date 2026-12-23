# Issue57 - exact offline Runner installation and recovery preparation

Current result: the side-by-side installation, protected profile and explicit
local launch selection are complete. [Actual installation and limits](issue57-runner-installed-20261222.md),
[sanitized receipt](evidence/issue57-runner-installed-20261222.json). Live
compatibility remains NOT VERIFIED; initial Direct unavailability was followed
by TCP/strict auth-free TLS PASS after manual protected-network restoration.
The procedure below records the reviewed installation scope, not live SQL proof.

Preparation only. No installation, protected configuration/ACL access or change,
database connection, Production PREFLIGHT/APPLY, role/grant, SSL, deployment or
Stripe action was performed for this document. The previously accepted H1 and
Runner tests are reused. The owner must separately approve the concrete Runner
installation window; H1 approval does not authorize it.

## Fixed source and package boundary

Candidate full source checkout:7e6ba826f01cb962a8f490ce48d4f278645a1d9e.
Runner code is unchanged from00aaf1e0ee39d555e95c51d80c868601288e3c58.
Previously installed source:bb0ef24186462bb4bca8e3ea9b6b1b6500a5d466.
[Exact-head matrix](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51120448351)
passed10/10 jobs, including full Runner/preflight and verified cleanup.

[Canonical source inventory](evidence/issue57-runner-source-inventory-20261222.json)
records76 support files, their exact Git blob IDs/byte lengths/SHA256 and change
classification against the old source. It includes all11 local-maintenance
files, four unchanged BAT launchers, guarded migration entrypoint, locked package
manifests, public CA and complete55-file migration chain/schema/lock metadata.
The ordered path/hash set digest is
cb4caf1f5807aae92c782f7e9c0f56ed5da09b6882cb50a7265847190f553236.
These are public source hashes, not key/archive/profile fingerprints.

This inventory is NOT a standalone executable scripts ZIP or a deletion allowlist.
Get-GitCheckpoint requires a complete clean checkout, exact approved HEAD and
expected origin; schema/migration/guard checks need the repository. Prisma CLI
requires the matching locked node_modules installed without build/deploy/migrate
scripts. Keep Git metadata and all tracked files. Windows CRLF bytes may differ
from canonical Git blob bytes; do not rewrite line endings to force a disk hash
match. Use the existing Git-based migration-byte and checksum checks.

Installed source has no reader-policy/structure, lock-safety or Session modules;
its Prisma formatter uses sslrootcert. Candidate uses sslcert and retains strict
CA/hostname checks. Copying one corrected core.ps1 into the old package is unsafe:
it imports the new companion modules. No partial module update is proposed.

## Preconditions for the separate installation-only window

1. Owner approval names this exact source and the protected reader-only profile
   candidate, and excludes Production PREFLIGHT/APPLY, migrations, role/grant,
   SSL, application deployment and compute changes. Review current main before
   the window; preserve released shared-demo isolation through later releases.
2. No Runner operation is in progress. Reconcile retained attempt receipts before
   switching launchers; an interrupted Apply is not permission to retry.
3. Keep the old source checkout/profile as an inactive recovery pair. Record
   their actual local tracked state and protected source/profile fingerprints
   privately at installation time; this source inventory is not that evidence.
   Do not copy credentials into the source tree or publish local paths/hashes.
4. Verify the proposed protected profile using the already reviewed offline
   parser/diff. The intended change is only analyticsReaderPolicyProfile v1,
   with exactly version and independently approved readerRole. Existing Direct
   endpoint, application identity, environment file, CA and directories stay
   fixed. No runtime/outbox profile and no inferred Session mode.
5. Recheck ACL/reparse/owner guards privately without weakening them. Earlier
   public-CA inspection noted inherited DACL entries with no unexpected principal;
   inheritance alone must not be relabeled an Assert-PrivateAcl failure, because
   that read guard checks allowed ACEs while Test-ExactPrivateAcl has a distinct
   write/idempotence contract. A new actual refusal is STOP, not blanket ACL repair.

## Installation-only operation and acceptance

Prepare a separate clean Git checkout at the approved source; do not overwrite
the installed checkout in place. Resolve locked dependencies with lifecycle
scripts disabled and verify Prisma5.22/Node24/PostgreSQL18 tooling. Preserve the
existing approved interpreter/launcher contract; no Execution Policy change or
alternative interpreter to evade refusal. Existing BAT defaults remain unchanged.

After the owner-approved switch, point only the local operator launcher at the
new complete checkout and separately approved protected profile. Do not copy
old plan/HMAC/report/attempt files into a fresh environment as new authorizations.
Use only existing offline STATUS/REPORT if needed; they report last observations
and explicitly say current DB state UNKNOWN. An offline status is not a live
compatibility preflight or evidence of SSL readiness. No SQL/migration command is
part of this installation-only acceptance.

Acceptance records actual source HEAD/clean state, support-file provenance,
tool versions, protected profile diff/ACL decision and selected launcher target,
with no database/Production side effect. These installation checks were later
completed as recorded in the linked actual receipt; no live preflight was run.

## Compatibility, history and outbox boundaries

The minimal contract verifies exactly seven existing permissive SELECT policies
on Organization/User/Lead/Client/Case/Service/Task, exact CURRENT_USER reader
predicate, TO PUBLIC, existing table RLS flags and no WITH CHECK. It issues no
DDL/grants and does not replace the application role with the reader. Unexpected
runtime/outbox/cleanup policies, policy definitions or sequence/default-ACL drift
remain STOP. The old integrated38-policy proposal is not an installation source.

This window neither changes retention/history tables nor activates file cleanup,
outbox worker or new CRM runtime roles. It proves no worker replay/lease/cleanup
compatibility. Those remain a distinct release with its own exact policy contract,
restricted-role tests and guarded Runner support. Never grant more rights or
drop history/policies to make a preflight pass. New sequences with split
owner/runtime roles remain unsupported and must refuse.

## Recovery and subsequent live verification

If local source/profile/launcher validation fails, freeze operation and restore
only the recorded launcher/profile pair under the window's explicit recovery
authority. Preserve evidence and candidate source; do not delete backups/plans.
This is workstation selection recovery, not database rollback. The old Runner
cannot validate the existing reader policies and has the wrong Prisma CA option;
restoring its files is not permission to resume maintenance against today's DB.
Keep maintenance operations stopped until a compatible reviewed pair is selected.

A later explicitly scoped read-only compatibility window may prove actual
Direct identity, strict trust and reconnects with approved profiles, and select
a freshly authorized NoMigration preflight if that is the agreed operation.
NoMigration skips backup/restore/simulation and must not be called a fresh restore
test. Any source/profile/role/transport change invalidates prior sealed plans.
Do not run an old plan; never interpret a new preflight as Apply approval.

Only after installed-client and external-client closure plus actual deployed CRM
configuration proof can the separate client release and SSL Enforcement windows
proceed. H1 standalone private-runtime PASS does not attest those clients. No
automatic rollback, password reset, alternative host or weakened TLS is proposed.

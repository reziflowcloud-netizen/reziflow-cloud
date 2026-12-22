# Issue57 - non-app clients and installed Runner readiness

Latest result: installed libpq18.6 and Prisma5.22 own-role/physical identity,
strict client trust, READ ONLY metadata and controlled reconnect PASS on Direct
and existing Transaction6543. Direct backend TLS true; Pooler backend false.
[Actual bounded driver report](issue57-authenticated-driver-check-20261222.md).
This supersedes earlier NOT VERIFIED driver statements; it is not a full live
preflight/restore/migration or a claim about captured Vercel configuration.

Current installed source is7e6ba826f01cb962a8f490ce48d4f278645a1d9e with the
exact protected reader-only v1 profile and verified explicit local launchers.
Oldbb0ef241/profile retained unchanged. [Actual installation](issue57-runner-installed-20261222.md).
STATUS0 reports historical data/current DB UNKNOWN; installed live compatibility
is NOT VERIFIED. Initial Direct unavailability was followed by TCP/strict TLS1.3
PASS after manual network restoration, using Node SSLRequest only, no identity/
password/SQL. Actual installed-driver authentication remains unverified. Below
is the historical comparison/preparation record.

Prepared on 2026-12-22 from operator source
778e3a3a37b2981876326257f9456ace02cb75f3, released main
e1d5406fa388dfe35dba02bdfa94ad2962baa7b9 and installed Runner
bb0ef24186462bb4bca8e3ea9b6b1b6500a5d466. The split-role/outbox proposal is
historical preparation in #33 source8425442a972891ed843ef3c944c17b2889da3832;
its package has not been installed. No Production database connection, PREFLIGHT,
APPLY, package/profile/ACL change, credential installation or Stripe request was
performed for this inventory. Private paths, hosts, roles and account IDs omitted.

## Actual local classification

| Workload | Actual installed client/configuration | Result and boundary |
| --- | --- | --- |
| Runner psql metadata/locks and pg_dump backup | PostgreSQL18.6 tools; protected Direct5432 source; child environment injects PGSSLMODE=verify-full and approved PGSSLROOTCERT | Correct strict libpq configuration by source inspection. No current network/reconnect proof; retain existing accepted evidence, not a new PASS |
| Runner pg_restore and disposable clone | PostgreSQL18.6; existing local-clone guard and private scratch | No Production restore attempted. Local synthetic exception is not remote TLS permission |
| Runner Prisma migration child | Prisma/client5.22.0, Node24.14.0; installed URI formatter adds sslmode=require and sslaccept=strict with sslrootcert | NOT READY: sslrootcert is the libpq option; corrected Prisma formatter uses sslcert. Do not equate the correct libpq path with this child |
| Runner application identity check | Protected configured application route is Shared Pooler6543, distinct from Direct5432 maintenance route | Topology confirmed locally, not deployed Vercel configuration. No change to either URL or fallback route |
| Candidate explicit Session maintenance mode | Available only in newer source, port5432 with Dashboard attestation, identity/backend TLS/snapshot/lock proof | Not installed or selected in current protected profile. Existing Transaction6543 metadata is not authorization for Session substitution |
| Standalone database scripts/imports/exports | Separate executable clients, not app-route graph | Must reconcile operational owners and actual use against the full non-app inventory; PR59 graph alone cannot attest them |

Both protected raw URL queries omit explicit sslmode/sslaccept/sslcert/sslrootcert;
the installed libpq wrapper supplies its TLS policy separately. Approved hosts
match the respective protected expectations. No connection string was emitted.
Environment-file DACL inheritance is disabled, with no unexpected principals.
The public CA has no unexpected DACL principals but inherits its DACL; no ACL was
changed or blanket closed-file claim made for that certificate.

The installed public certificate and repository certificate have identical DER
SHA256 fingerprint807025AD50D4ED219D2C9C7D299C004F824EB00CF7F65AFEF607D07B72E6CAFA,
expire2031-04-26T10:56:53Z, and contain no private key. Their PEM file bytes differ;
certificate identity and PEM byte hashes are distinct facts. This verifies the
local trust artifact only, not a deployed CA path or live certificate chain.

## Confirmed installed-package gaps

Installed core differs from current candidate; installed package does not contain
the newer lock-safety or Session Pooler module. No package overwrite was made.
The installed protected profile has no explicit transportMode, maintenanceRole,
crmPolicyProfile or cleanupPolicyProfile. It must not be silently upgraded by
adding broad privileges or disabling guards.

The installed Get-PinnedPrismaUri was extracted as a single function from its AST
and called with an artificial .invalid URL/configuration only: strict flag true,
sslrootcert present, sslcert absent, target unchanged, network calls0. The current
corrected source's existing tests/local-maintenance/prisma-transport-tests.ps1
passed39/39 transport/diagnostic checks, also with no database connections. This
confirms a real source/configuration gap, not an actual failing Production DDL run.

The later #33 structure-proof source has closed exact crmPolicyProfile and
cleanupPolicyProfile contracts. Existing retained evidence reports14 outbox,
11 CRM policy and129 structure checks; it was not rerun or represented as a
current installed-package PASS. The newly prepared reader policies make this
distinction material: a future Runner must prove the exact reviewed policy set,
not ignore RLS or delete policies to make a preflight pass.

## Required separate package/profile rehearsal

1. Select a pinned reviewed Runner candidate which retains #56 and includes the
   corrected sslcert formatter, lock/structure guards and exact policy contracts.
   Review its diff from the actual installed package; do not install the union of
   obsolete application PR stacks. Record package hash and unchanged old profile.
2. In an isolated synthetic clone with no Production profiles/credentials, use
   distinct real owner/runtime logins and exact reviewed runtime/reader/worker
   policies. Exercise dump/data/structure restore and capability fingerprints.
   Reuse applicable accepted evidence; rerun if selected source/profile differs.
3. Preserve refusal for wrong host/project/database/system identifier, role
   swap/membership/BYPASSRLS, wrong CA/hostname, missing/excess rights, unknown
   migration/policy SQL, sequence default-ACL drift and new sequences with split
   owner/runtime roles. Split-role sequence assumptions must still STOP until
   independently supported; no GRANT merely to obtain PASS.
4. Prove export snapshot/lock continuity, schema/data checks, bounded timeouts,
   plan/HMAC/time/consumption and stale-plan refusal. Any changed role/profile/
   transport invalidates old plans. Never run old plans against the new profile.
5. Only after owner approval install the exact package/profile in a distinct
   Runner window, retaining the old closed profile and private evidence. No
   migration or role/SSL cutover is implied. A live read-only compatibility
   preflight, if required, still needs its separately authorized scope.

## SSL window and rollback boundaries

The installed Runner is not a GO for CRM Enforcement or role switching. Readiness
requires the corrected pinned package/profile rehearsal above, complete actual
client inventory, deployed-runtime CA/strict-TLS attestation and explicit windows.
Do not combine Runner installation, application role/grant cutover, migrations,
compute and SSL Enforcement. Do not change the protected Direct endpoint or use
the app Pooler credentials as a maintenance fallback.

For a pure client/TLS update, retain credentials/host/database, strict trust and
the recorded prior package/profile. After separate Enforcement approval, verify
reconnects and backend TLS, health and locks in the authorized manner. Freeze on
new TLS/pool/identity error; no automatic rollback, password reset or weaker TLS.
Any approved package/profile restoration uses the exact recorded former state;
an incompatible old package must not consume new plans or process new policies.
Enforcement reversal is a separate operator decision. Keep #56 protection in any
application rollback and retain history/outbox semantics.

## Selected minimal operator candidate

Selection is now concrete: released-main/58 operator source with its corrected
sslcert formatter, lock and Session modules, plus only the exact seven-reader
policy verification contract. The #33 contract requires31runtime+7reader policies
and is unsuitable for today's reader-only state; neither it nor its outbox/grant/
application stack was copied. New analyticsReaderPolicyProfile v1 has exactly
version and readerRole, bound to the exact existing seven definitions and table
flags. It cannot substitute reader for application identity. Default refusal,
unknown/runtime/outbox policy refusal and the split-role new-sequence STOP remain.

The contract reads metadata only; it installs no roles, grants, policies or login.
All policy definitions enter the sealed structure fingerprint and actual restore
comparison. No existing protected profile or installed package was updated.
The required profile diff for a later approved window is adding only this reader
contract to a reviewed copy, retaining the existing application identity, Direct
target and CA. Missing/mismatched version/role/definitions refuse rather than infer.
A separate protected candidate profile has now been created and read offline by
the candidate parser: only analyticsReaderPolicyProfile added, source configuration
hash unchanged, other fields identical, ACL accepted. It is not selected/activated;
no database connection or installed profile/credential/CA change occurred.

New synthetic PostgreSQL regression uses the reviewed seven-policy SQL fixture
(SHA2567d40442c19f9a3d5963046ceeb0f97a4f93629f7dcabd966940a8c3cd4e83bc3
after EOL normalization), actual fresh dump/restore without source role creation,
policy/RLS/role/version mutation refusals and split-role sequence refusal. CI matrix
now runs this check on every already configured PostgreSQL17/18 minor. Existing
structure, transport and lock guards are reused; no Production preflight.

Local final candidate checks PASS: reader-only PostgreSQL18.6 suite18/18 with
verified cleanup; existing actual structure/dump/restore suite129/129 with
verified cleanup; targeted Prisma transport/diagnostic suite39/39. No Production
profile used. All four native-version and five cross-version jobs subsequently
passed in the final operator CI recorded below. This candidate does not implement
a general runtime-role/outbox cutover; those remain separately reviewed work.

Continuation verification: all four native-version structure jobs and five
cross-version jobs passed in CI. The full Runner job exposed stale fixture
assumptions: a historical October example accidentally included the later December
migration; another harness still assumed the October migration was last. Test-only
fixes preserve the exact historical54-file boundary and independently verify the
entire current55-file chain, then select the actual final additive migration as
the pending local test. No checksum/ledger/restore/lock guard source was changed.
Full local Runner and full synthetic preflight both PASS on PostgreSQL18.6 with
exit0 and successful cleanup. Final exact-head CI remains authoritative; failures
at superseded fixture revisions are not a claim of Production DDL failure.

Final tested operator code is00aaf1e0ee39d555e95c51d80c868601288e3c58;
[full PostgreSQL/Runner CI](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51113089117)
PASS, including all10 jobs and normal cleanup. H1 separately proved the standalone
Vercel private runtime CA/strict-TLS/cold-warm-reconnect path and was removed;
this is not installed Runner or deployed CRM proof.

Installation/profile/launcher evidence is now PASS. Remaining gates: current live Runner
connection/reconnect proof if required/authorized, active non-app client inventory
and deployed CRM client TLS attestation. MCP OFF; CRM reader NOLOGIN. A local
synthetic package rehearsal is not installed-package or Enforcement readiness.

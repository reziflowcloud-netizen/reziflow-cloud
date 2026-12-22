# Maintenance Runner split-role compatibility — prepared, not installed

Current implementation/evidence is in [December21 release readiness](production-release-20261221.md).
Draft33 adds a closed exact-hash contract for the outbox migration, exact3-policy
restore proof with explicit protected cleanupPolicyProfile version1/runtimeRole/
workerRole, and a sealed effective application-capability fingerprint including role OID. Default
policy rejection and unknown SQL/body/role rejection remain. Real restricted
LOGIN proves the same cluster without extra GRANT; actual dump/restore needs no
source role OIDs.14 new PostgreSQL checks and129 existing structure checks pass.
Existing TLS/host/cluster, Git, ledger/checksum, lock, structure/data restore,
plan/HMAC/time/consumption and future new-sequence guards are preserved. No
installed package/configuration or Production role changed. The operator must
review/install a pinned package before the separately authorized migration and
coherent role/profile cutover. New sequences with split owner/runtime still STOP.

The observed existing32-table RLS/no-policy baseline additionally needs the
explicit crmPolicyProfile version1/runtimeRole/readerRole. The exact31 runtime
and7 column-reader policies plus3 outbox policies have a closed contract, with
11 real restore/mutation checks. No generic policy parser, PUBLIC privileges,
BYPASSRLS or RLS disabling. This preserves the existing shared-role/API tenant
boundary; Production policy installation still requires its own authorization.

The following earlier proposal is historical context, not executable configuration
or a requirement to add a broad new profile/grant. Current implementation retains
existing owner and application identities and extends only the proved contracts.

# Maintenance Runner role split — separate proposal, no guard changes

Current Runner, protected profile and Production roles remain unchanged. No
PREFLIGHT/APPLY or Production connection audit is part of this proposal.

Use two explicit protected identities: migration/owner Direct for authorized DDL,
and the selected CRM runtime login for runtime capability checks. A private
Analytics/MCP role is a third isolated identity and never substitutes for either.
Keep existing strict TLS, exact host/database/current_user/session_user, ownership,
structure, drift, lock, bounded-query, sealed-plan, timestamp, ACL and consumed-plan
checks. No automatic fallback, SET ROLE, admin membership or repair on refusal.

Proposed versioned profile extension (placeholders, not executable configuration):

```json
{
  "profileVersion": 2,
  "migrationIdentity": {"expectedRole": "<approved-owner>", "transport": "<existing-approved-Direct-profile>"},
  "applicationIdentity": {"expectedRole": "<approved-runtime-login>", "capabilityProfileHash": "<reviewed-fixed-matrix-hash>"},
  "schemaOwner": "<approved-migration-owner>",
  "allowedRuntimeCapabilities": "<explicit-reviewed-table-sequence-function-profile>"
}
```

The compatibility change must distinguish object ownership from application
capability. Runtime is expected NOT to own schemas/tables/sequences. Sequence
USAGE/nextval/RETURNING checks use the runtime connection; sequence setval/DDL and
default-privilege ownership checks use the explicitly bound owner connection.
No weaker transport or identity comparison is implied. Include both identities,
role OIDs, membership/ACL fingerprint, exact transport metadata and profile version
in sealed plans. A role/profile change invalidates all older plans.

Before enabling that profile, require synthetic real-LOGIN tests for swapped
owner/runtime URLs, username/project mismatch, wrong database/host/CA, unexpected
role membership or BYPASSRLS, missing required DML/USAGE, excess DDL/SET ROLE,
unknown tables/default ACL drift, locks/timeouts, schema fingerprint changes and
plan replay/tampering. All must refuse without fallback or mutation. Exercise
normal maintenance through the owner identity and ordinary CRM requests through
the runtime identity without grants being widened.

This is an independently reviewable Runner change, not part of atomic deletion
PR36. Current SI-only history conflicts and new cleanup-outbox rights/RLS/worker
policy remain separate deployment gates. Existing Client DELETE rollback is fixed
in Draft36; granting history DELETE or bypassing the Runner guard is not a solution.
Only after that compatibility PR and CI are reviewed may an operator separately
approve credential provisioning, profile migration and role-cutover window.

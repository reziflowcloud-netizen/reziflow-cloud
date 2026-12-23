# Issue57 C1 — installed Runner versus split roles

Offline source review for coordinator7989027213. Installed source
`7e6ba826f01cb962a8f490ce48d4f278645a1d9e` and its corresponding operator scripts
were read without executing the Runner, loading profiles, reading credentials,
connecting to a database/provider or changing files in the installed package.
The inspected installed script files have no working-tree diff. Accepted
[Runner10/10 CI](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51306132060)
is reused within its original contract; it is not split-role/outbox readiness.

[New local role capability evidence](issue57-c1-role62-local-20261223.md) is a
separate subject. It preserves restricted identity/history refusals and reproduces
unsafe released deletion outcomes. A role switch remains NO-GO.

## Exact source gates

Line references below are pinned to installed source7e6ba826; no active profile
contents or private role/target identifiers were inspected or published.

| Source / call | What it actually requires |
| --- | --- |
| [session-pooler.ps1:140–147](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/7e6ba826f01cb962a8f490ce48d4f278645a1d9e/scripts/local-maintenance/session-pooler.ps1#L140) | Distinct maintenance/source and application inputs. Ordinary mode selects DIRECT_URL versus DATABASE_URL; explicit Session mode selects separate attested Session inputs. It does not substitute the maintenance actor into the application probe. |
| [runner.ps1:74–125](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/7e6ba826f01cb962a8f490ce48d4f278645a1d9e/scripts/local-maintenance/runner.ps1#L74) | Get-CheckedState obtains structure/ledger/snapshot, then Get-ApplicationRoleState and lock safety. Physical target, app role, transport and exact structure-proof digest enter the sealed fingerprint. |
| [core.ps1:804–843](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/7e6ba826f01cb962a8f490ce48d4f278645a1d9e/scripts/local-maintenance/core.ps1#L804) | Get-ApplicationRoleState calls Get-DatabaseIdentityState using the APPLICATION input. That query reads current/session user, own backend TLS, version, database OID and pg_control_system().system_identifier. Missing/unverifiable control identity fails closed; actual app database/OID/cluster/current-role must match the maintenance snapshot/configuration. |
| [session-pooler.ps1:211–265](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/7e6ba826f01cb962a8f490ce48d4f278645a1d9e/scripts/local-maintenance/session-pooler.ps1#L211) | Explicit Session mode additionally checks session/current-role equality, backendTLS=true and retained PID/snapshot/read-only/isolation/advisory-lock continuity. A different transport is not an implicit fallback. |
| [structure-proof.ps1:180–195](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/7e6ba826f01cb962a8f490ce48d4f278645a1d9e/scripts/local-maintenance/structure-proof.ps1#L180) and [259–290](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/7e6ba826f01cb962a8f490ce48d4f278645a1d9e/scripts/local-maintenance/structure-proof.ps1#L259) | Assert-StructureProof delegates ALL observed public policies to the closed reader contract. Reader-as-application identity refuses. Exact policy/routine/trigger/table descriptors enter the digest used before/after restore and final Apply rechecks. |
| [analytics-reader-policy-contract.ps1:3–30](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/7e6ba826f01cb962a8f490ce48d4f278645a1d9e/scripts/local-maintenance/analytics-reader-policy-contract.ps1#L3) | No profile permits zero policies only. The optional profile has exactly version=1 and readerRole; it accepts exactly seven legalhub_reader_v1 SELECT policies on Organization/User/Lead/Client/Case/Service/Task, exact current-user expression, descriptors and RLS flags. It explicitly supports no runtime/outbox policies. |
| [core.ps1:856–874](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/7e6ba826f01cb962a8f490ce48d4f278645a1d9e/scripts/local-maintenance/core.ps1#L856) and [901–962](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/7e6ba826f01cb962a8f490ce48d4f278645a1d9e/scripts/local-maintenance/core.ps1#L901) | For audited migrations that create sequences, distinct migration/application roles stop at SEQUENCE_PERMISSION_UNPROVEN_DIFFERENT_ROLE. Default-ACL assumptions, owned-loopback non-superuser probe and final permission rechecks remain mandatory. This is conditional on new sequences; it is not evidence that a no-sequence configuration change failed. |

## Capability requirement is not a proven denial

The new owned PostgreSQL18.6 restricted-role fixture already had permission to
execute pg_control_system(), and the actual call succeeded WITHOUT an extra grant.
Do not claim that NOINHERIT or non-administrative flags alone deny that function,
or report a local negative that did not occur. The real Production actor's
capability remains UNKNOWN; no fresh read was authorized or performed here.

If a later separately authorized bounded check establishes that the selected
application actor lacks this capability, the existing Runner must fail closed.
Do not grant pg_control_system()/pg_monitor/group membership merely to pass,
borrow an administrative login, replace system identity with a URL digest/host/
database OID, or infer the app connection's cluster from another connection.
A new metadata helper is NOT the default remedy. Only after an actual denial and
an explicit architecture/role/source review could a minimal helper or different
supported attestation design be considered. It must still prove the actual app
connection's physical target, with exact ownership/ACL/body/search-path and restore
contracts. Nothing of that kind is implemented or authorized in this batch.

## Confirmed compatibility gap and concrete future path

The confirmed installed-source blocker is the exact seven-policy reader-only
contract. Adding the separately proposed runtime policies and outbox policies
causes an unsupported policy set; existing ordinary capability successes and
10/10 CI do not make that new set accepted. Do not ignore or delete policies,
accept a name/count alone, disable RLS or copy an obsolete integrated Runner
contract as an installation shortcut.

1. Keep the existing installation/profile/launcher unchanged and perform no
   Production PREFLIGHT/APPLY. A TLS-only C1 decision and a CRM role/outbox switch
   remain separate; this review approves neither the administrative LOCAL actor
   nor a new app actor. Resolve installed identity/provenance independently.
2. For a future split-role window, select a dedicated compatibility source on
   the then-current released baseline preserving#62 case filters/bulk checks and
   the shared-demo guard. Review an explicit closed policy contract v2 for the
   exact runtime, reader and outbox set: schema/table/command/roles/expressions,
   RLS/FORCE flags, descriptors and any routine/trigger dependency. Unknown or
   mutated definitions still refuse. Keep the v1 reader-only path closed.
3. Keep four identities distinct: authorized maintenance/migration owner,
   limited CRM web actor, isolated MCP reader and separate outbox worker. Preserve
   web enqueue-only and worker limited lease/state-update boundaries, append-only
   history and denied administration/DDL/TRUNCATE/SET ROLE. Role policies do not
   replace application organization predicates. Test#62 scoped CaseStatus reads.
4. Model role/ACL/sequence privileges separately from public-data restore.
   [core.ps1:1150–1183](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/7e6ba826f01cb962a8f490ce48d4f278645a1d9e/scripts/local-maintenance/core.ps1#L1150) dumps public schema with no owner/privileges;
   [1322–1333](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/7e6ba826f01cb962a8f490ce48d4f278645a1d9e/scripts/local-maintenance/core.ps1#L1322) restores only to its owned disposable target. That does not restore
   Production logins/grants/private-store contents or prove worker capabilities.
   Future v2 must define and test exact synthetic-role/policy restore semantics
   without copying credentials. Split-role new-sequence/default-ACL STOP stays
   until a separately reviewed bounded model proves it; no broad GRANT workaround.
5. Rehearse only that new candidate/contract locally with exact policy and
   privilege mutation refusals, snapshot/lock continuity, data/structure restore,
   non-superuser application/worker capabilities, outbox leases/retries, history
   preservation and cleanup. No fresh driver/vendor/Preview run is needed merely
   because the earlier contract's accepted evidence is being reused.
6. Bind the new source/profile/identity/contract/structure proof to a NEW protected
   record and fresh sealed plan. Preserve source/ledger/hash drift, backup seal,
   plan freshness/consumption/attempt marker, interactive separate approval and
   final checks under the target/database locks. Do not edit or reuse old plans.
   Only a separately approved installation window may switch local launch/profile;
   roles/grants, atomic deletion/outbox deployment, migrations and Enforcement each
   retain their own concrete authorization and rollback boundaries.

No new Runner implementation, metadata helper, policy version, role/grant, profile,
installation, live check or source migration was performed by this source review.
Existing guards and the older installation remain intact. Runner readiness for a
new split-role/outbox cutover is **NOT ESTABLISHED**.

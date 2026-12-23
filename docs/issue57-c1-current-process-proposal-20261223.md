# Issue57 C1 — bounded current-process observation proposal

Coordinator7989027213. **Prepared only, not executed or authorized here.**
Existing authorized local installation receipts do not establish the actor or
DB input captured by the running#62 deployment. The existing LOCAL actor is
administrative; this proposal does not approve it. No provider, current-process,
DB, log or secret-read operation was performed to prepare this document.

## Exact subject and capability prerequisite

The subject is the already selected immutable#62 deployment bound in the new
separate inactive protected source/recovery record. Preserve its case-filter,
organization-scoped CaseStatus bulk lookup and shared-demo guard. Pin its exact
source/deployment privately; a normal independent DB client is a different
subject and cannot supply current-process evidence.

Use only an existing reviewed operator capability that can run against the
actual already-instantiated shared Prisma client inside THAT deployment/process.
No public diagnostic route or general-purpose SQL execution endpoint is proposed.
No such supported execution capability is established in the reviewed records.
The#62 application has no accepted one-shot metadata hook; available source/build
traces and ordinary runtime-log access cannot manufacture one. Before execution,
the operator must establish the exact safe invocation mechanism and its authority.
Do not extract runtime credentials, enable a debugger, grant access or use an
undocumented process-injection mechanism to obtain it.

A newly instrumented build would be a different deployment with newly captured
settings. Its result can attest that future artifact, **not retroactively prove
what the current#62 process captured**. It needs a separately reviewed exact
source/delta and Production deployment window; none is approved by this proposal.
If the required existing-process capability is unavailable, record UNAVAILABLE
and choose the explicit protected-replacement/provenance decision path instead
of claiming current actor equality. Do not silently overwrite the#56 proposal.

## Proposed R1 scope — one technical read, no retry

Future explicit authorization must bind the exact current immutable target,
operator/capability, one observation within a named UTC window of at most15minutes,
the expected protected comparison record and this output schema. Expiry or any
source/target mismatch refuses before SQL. No CRM user/customer data is requested.

- Invoke the actual imported shared application Prisma singleton; no standalone
  Prisma/libpq probe and no replacement credentials. Integration stays OFF.
- At most one READ ONLY transaction, maxWait1s/total6s, statement timeout3s and
  lock timeout1s. Read only current database/user/session, own pg_roles flags,
  own pg_stat_ssl row, counts of this role's memberships/admin options and
  relation/schema/function ownership. No pg_authid/password catalogs, business
  rows, other sessions, query text or pg_stat_activity snapshot.
- Expected role/target comparison is performed privately. Do not publish a role
  name, username hash, host, IP, database identifier, credential or raw result.
  A private control-system binding check may be used only if already permitted;
  otherwise report UNKNOWN, without adding EXECUTE or any other grant.
- Do not disconnect/reconnect the live application, kill sessions, rotate a
  credential, write DB/configuration, change TLS or call providers. On denial,
  timeout or mismatch stop; no fallback host, wider privilege or automatic retry.
- Emit only the fixed sanitized receipt below over the approved operator path.
  No request body/header, token, connection string, exception detail or full
  client/environment serialization. The disposable-role fixture tests validate
  this SQL scope, not the invocation capability or current Production actor.

Allowed receipt fields:

```json
{
  "event": "C1_CURRENT_PROCESS_OWN_METADATA",
  "selectedSourceMatched": true,
  "selectedImmutableMatched": true,
  "actualSharedAppClient": true,
  "currentUserEqualsSessionUser": true,
  "samePrivatelyExpectedActor": null,
  "samePrivatelyExpectedTarget": null,
  "readOnly": true,
  "ownFlags": {
    "superuser": false,
    "createRole": false,
    "createDatabase": false,
    "replication": false,
    "bypassRls": false,
    "login": true
  },
  "membershipCount": 0,
  "adminOptionMembershipCount": 0,
  "ownedRelationCount": 0,
  "ownedSchemaCount": 0,
  "ownedFunctionCount": 0,
  "backendTls": false,
  "queryCountBoundRespected": true,
  "status": "EXAMPLE_ONLY_NOT_AN_OBSERVED_RESULT"
}
```

The booleans above are a schema example, not acceptance expectations forced onto
the actual actor. Preserve observed administrative flags/backendTLSfalse/UNKNOWN
without transforming them into PASS. Role identity matching is not approval of
its privileges. SQL's backend TLS field cannot attest the frontend trust flags
or CA-file resolution; those require their own actual-process/configuration
observations. This one-read identity proposal is not the full C1 health proof.

## Separate least-privilege decision

Use the new disposable LOCAL fixture results for#62 and the explicitly separate
Draft36 history/outbox fixture. They cannot establish an installed Production
role or authorize switching roles. Any current Client DELETE/history failure
must be closed by reviewed atomic-deletion/outbox code and tested grants, not by
adding history DELETE, TRUNCATE, DDL, owner, BYPASSRLS or maintenance membership.
Maintenance Runner retains its own guarded identity and lifecycle; never borrow
it for application runtime or relax its guards. C1 TLS configuration and a CRM
role switch are separate future decisions.
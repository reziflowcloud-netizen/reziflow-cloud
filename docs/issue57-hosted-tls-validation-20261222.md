# Issue57 - isolated hosted validation and redacted client diff

H1 executed with explicit owner authorization on 2026-12-22; actual hosted TLS
and teardown PASS. MCP remains OFF and the CRM reader remains NOLOGIN.
The inactive probe factory is scripts/security/hosted-tls-readiness.mjs; importing
it neither mounts a route nor reads an environment variable or contacts a DB.

## Executed H1 and cleanup

Exactly one protected Preview was built from Draft60
0a42d49ebe94f51744a40bd2787e5fc86f957dac; its [18-check Linux CI](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/51112516524)
and actual provider Git build receipt matched that revision. Existing project
settings/protections were retained; no additional project or subscription.
Eighteen temporary Sensitive entries targeted only the dedicated Preview branch,
including nine neutral masks for inherited settings. The only reachable database
credential was the existing private runtime; DIRECT_URL was unreachable dummy
configuration. No owner, publisher or CRM credential was installed.

At17:07:21Z actual Prisma5.22 returned HOSTED_TLS_METADATA_PASS: pinned CA at
/var/task/certs/supabase-prod-ca-2021.pem, strict options, private role/physical
binding and backend TLS true for cold/warm/disconnect-reconnect checks3/3.
Reads were bounded own-connection metadata only. Unauthenticated platform access
redirected302; wrong bearer refused401; authorized metadata response200.
The probe emitted no application logs; a deployment-scoped runtime-log lookup
returned none. This is intentionally not a server-log business-event receipt.

The deployment-only share link had a bounded TTL and was revoked without
regeneration. Preview deletion was visibly confirmed; its lookup and old
authorized endpoint both return404/DEPLOYMENT_NOT_FOUND. All18 branch entries
were removed, branch count0, original33 IDs/scopes/types unchanged. Teardown
verified17:12:15Z, well before the configured17:51:57Z expiry and60-minute cap.
Ephemeral bearer/access-cookie memory was discarded. Provider deletion has a
one-day recovery period; this does not assert physical erasure of retained
snapshots. Established private role credentials were not rotated or reinstalled.

Production remained READY at e1d5406fa388dfe35dba02bdfa94ad2962baa7b9,
public login200; no Production environment, aliases, deployment, database, roles,
SSL or installed Runner change. Stripe calls0. [Sanitized receipt](evidence/issue57-h1-hosted-tls-20261222.json).
H1 attests only this standalone artifact/private connection. It does not attest
the deployed CRM Sensitive values, Next function layout or CRM Pooler backend leg.

## Current protected configuration classification

The existing protected LOCAL profiles were inspected offline. Both omit explicit
Prisma TLS options; the Transaction profile also omits pgbouncer. This is not a
read of deployed Vercel Sensitive values. Source URLs were not modified/exported.
The offline planner preserves host, encoded credentials, database and unrelated
query values, refuses mismatched targets/duplicate or unknown TLS options and
never prints a URL. Its private receipt contains redacted changes only.

| Parameter | Local Transaction6543 proposal | Local Direct5432 Prisma proposal |
| --- | --- | --- |
| sslmode | absent -> require | absent -> require |
| sslaccept | absent -> strict | absent -> strict |
| sslcert | absent -> /var/task/certs/supabase-prod-ca-2021.pem | same candidate runtime path |
| pgbouncer | absent -> true | do not add |
| host/credentials/database/limits | preserve | preserve |

The Linux path is attested for the H1 standalone artifact only; its use in the
currently deployed CRM remains PROPOSED. Direct operator/libpq clients do
not use the Prisma URL plan: retain verify-full plus their approved CA. Installed
Runner's formatter/profile must be updated separately using the reviewed candidate,
not by editing its current raw URLs or borrowing Vercel credentials.

Runtime/deployed-value attestation is false in every offline plan result. No
boolean in the tool can authorize a deployment or Enforcement. Tests cover seven
planning/refusal cases, including no secret/host exposure through stdout/stderr.

## Actual Preview inheritance risk

Read-only metadata found nine project environment entries shared with Preview:
mail credentials/addresses, authentication/admin credentials and file-service
credentials. DATABASE_URL, DIRECT_URL and shared-demo binding are Production-only.
No values were decrypted or exported. An ordinary Preview build is therefore NOT
an isolated synthetic environment just because it has no Production DB URL.

Before a hosted validation, recheck metadata and explicitly neutralize every
inherited Preview value in the single deployment scope. Do not copy real values,
change project/global settings or assume an omitted override clears inheritance.
Use fresh synthetic authentication material and invalid mail/file destinations;
block any unreviewed new inherited variable. No CRM production credentials,
personal records, integration keys or owner DB connection may enter the canary.
[Vercel environment documentation](https://vercel.com/docs/environment-variables/sensitive-environment-variables).
For the prepared Git transport, overrides are temporary entries scoped ONLY to
the dedicated canary Preview branch. No other deployment uses that branch;
automatic deployment is disabled. Save the created entry IDs privately and remove
only those entries afterward. Existing shared/Production entries remain unchanged.
Read-only project metadata confirms existing Vercel authentication for non-custom
domains and password protection; default firewall, no custom header-log config.
Do not disable these protections or create a project-wide bypass. Any required
operator access link must be scoped only to this temporary deployment and expire
within the window; keep its secret out of logs and public reports.

## Prepared inactive probe contract

The factory accepts protected operator configuration, not request-provided DB
targets. It requires Preview mode, a maximum60-minute explicit lifetime, a
separate random opaque Bearer token (only its SHA256 verifier on the server),
the approved public CA and strict Prisma flags. Only the exact privately approved
private-store runtime login is accepted; owner credentials are refused. A fixed
physical binding must match independent protected evidence. Never derive it from
the canary response itself.

After authentication it verifies the actual certificate file/DER fingerprint and
absolute runtime location, then performs three bounded own-connection metadata
reads: cold, warm and after disconnect/reconnect. Each uses READ ONLY and a
3-second SQL timeout, checks current_user=session_user, the private runtime role,
expected physical binding and backend TLS true. It reads no CRM/private business
rows and issues no DDL/grants. Errors return a closed safe code, not engine text.
No request bodies, tokens, URLs or raw query results are logged. Concurrent calls
in one process refuse429; this is not a claim of a distributed rate limiter.
Authenticated deployment protection and a tightly controlled single operator
remain required. All requests fail closed after the deadline, even in a new
function instance.

Six synthetic unit/refusal tests exercise this factory with an injected metadata
client. They are NOT hosted, Prisma-engine or Production proof. Existing accepted
actual Prisma correct/wrong CA, hostname and downgrade controls remain separate.

## H1 procedure used under the owner's separate authorization

1. Use the existing LegalHub Vercel project only, one protected non-Production
   deployment for at most60 minutes. Do not create a project/subscription, change
   Production aliases/environment, disable deployment protection or publish MCP.
2. Package the reviewed inactive probe as a single validation function using the
   exact locked Prisma client/engine and approved CA artifact from the reviewed
   Linux build. Retain the source revision, instrumentation/adapter diff and
   artifact digests privately. Use the documented [Vercel function artifact
   contract](https://vercel.com/docs/build-output-api/primitives). Do not alter or
   bypass the CRM import inventory to mount a diagnostic route in Production.
3. Before launch, review that exact packaged adapter/output and the deployment-only
   environment allowlist. It must expose only the validation function, use the
   already provisioned PRIVATE runtime credential with connection_limit1 and
   bounded timeouts, and mask all inherited real credentials. DIRECT_URL remains
   a dummy unreachable value. No publisher/CRM/owner credential and no fallback.
   This document alone never authorizes a branch-scoped installation; the owner
   explicitly authorized the one completed H1 window separately.
4. Invoke once through the protected deployment. Compare the returned source
   revision, actual absolute CA location and sanitized cold/warm/reconnect result
   with the private operator record. Check safe platform logs and no outbound
   effects. A missing capability/privilege means STOP, never a new GRANT.
5. Disable/remove the temporary deployment at completion or deadline, remove its
   temporary branch-scoped credentials, discard the ephemeral canary bearer and verify
   refusal. Do not rotate/reinstall the established private role merely because
   a temporary probe was removed. Record any provider retention limitations.

The standalone adapter and offline packager are now prepared and reviewed:
see issue57-hosted-canary-package-20261222.md. Exact-head Linux CI generates the
single-function artifact and source/file receipt. Windows output is not marked
Linux-ready. The resulting Linux artifact and deployment-only configuration must
be compared before any later separately authorized launch. The completed H1
private-store PASS establishes that artifact's runtime trust/path only;
it does NOT attest current Production Sensitive values, every CRM function or
the CRM Pooler backend leg. Those require the separate reviewed client release
and Enforcement windows in issue57-tls-gate-20261222.md. Do not turn H1 into a
public general-purpose DB diagnostic endpoint.

## External clients and present limits

Windows scheduled-task inspection found no matching LegalHub database jobs;
Process/User/Machine scopes have no DATABASE_URL, DIRECT_URL, PGHOST, PGPASSWORD
or PGSERVICE entries. This does not exclude other machines or manually launched
tools. Available Vercel team metadata lists the LegalHub project; the owner's
other work may be in another workspace/account. A project name or a Codex
Vercel connector grant does not establish a PostgreSQL connection or its target.

One bounded read-only aggregate of current CRM client metadata matched the
protected physical binding: six other connections, two with backend TLS, two
unclassified by a coarse application-label check. No client names, SQL text,
addresses, account identifiers or CRM rows were returned. This momentary result
cannot classify the two connections or establish a complete historical inventory.
The owner's answer was uncertain; external-client closure is NOT confirmed.
Do not treat another project as independent from the CRM DB solely by its name.

No Stripe request/payment, historical data audit, Production write, role/grant,
SSL setting or installed Runner change in this continuation. The one authorized
Preview and temporary branch environment entries were created and removed as
recorded above. Earlier authorized narrow MCP identity changes remain recorded.

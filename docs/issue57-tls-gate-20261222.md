# Issue57 - CRM TLS gate and separate change windows

Status: NO-GO for CRM reader LOGIN, MCP activation and CRM SSL Enforcement.
Preparation only; no environment change, deployment or SSL toggle authorized by
this document. Existing staged single-pilot release approval remains conditional.

Latest bounded authenticated verification: installed libpq18.6/Prisma5.22
PASS on both approved Direct/Transaction paths, own role/physical binding,
read-only metadata and one controlled reconnect per driver/path.
[Actual matrix](evidence/issue57-authenticated-drivers-20261222.json).
Direct backend TLS true, Pooler backend false. Local candidate input is now
authenticated; current deployed Vercel input/actor and actual Next CA path are
still unverified. [Frozen candidate/recovery decision](issue57-client-release-recovery-20261222.md).
Installation/driver verification are complete, no repeat approval needed.

Final preparation details: [client evidence/provenance](issue57-client-evidence-contract-20261222.md),
[Sensitive-input and recovery boundary](issue57-client-release-recovery-20261222.md),
[exact Runner source/install window](issue57-runner-install-window-20261222.md).
These are reviewed preparations, not new live attestations or authorizations.

Update: Runner offline installation/profile/local selection now PASS at7e6ba826;
[actual result](issue57-runner-installed-20261222.md). Live compatibility is NOT
VERIFIED; after initial unavailability, unchanged Direct TCP/strict auth-free
TLS passed following manual network restoration. Client/SSL windows
remain unexecuted. [Only two residual workload categories](issue57-residual-client-closure-20261222.md)
need closure; no authoritative deployed DB-input receipt was found in the
reviewed scope. No further installation approval is needed for the completed step.

## Actual evidence and limits

| Path | Strict client CA/hostname | Backend TLS | Scope |
| --- | --- | --- | --- |
| CRM Transaction6543 | PASS | false | Existing approved protected profile, bounded own-connection metadata |
| CRM Session5432 | PASS | false | Dashboard-confirmed prospective Session route, no profile replacement |
| Private runtime Session5432 | PASS | true | Actual independent Prisma5.22 LOGIN and narrow rights |
| Private runtime Transaction6543 | PASS | true | Actual independent Prisma5.22 LOGIN, pgbouncer=true |
| H1 standalone Vercel private runtime | PASS | true | Exact Draft60 artifact, actual CA path and cold/warm/reconnect3/3; endpoint deleted |
| Private publisher Session5432 | PASS | true | Actual independent Prisma5.22 LOGIN, existing one-connection limit |
| Deployed CRM Vercel clients | NOT ATTESTED | NOT ATTESTED | Sensitive metadata is not the deployed value |

Vercel metadata confirms Production DATABASE_URL and DIRECT_URL are Sensitive,
with no branch override. Their values were not decrypted/exported. No MCP runtime
variables installed. Local protected profiles and successful handshakes do not
attest the exact deployed URL/options/CA path. The current two Pooler results are
consistent with [Supabase's explanation of the two TLS legs](https://supabase.com/kb/troubleshooting/pg_stat_ssl-shows-ssl-false-when-connecting-via-the-connection-pooler-59edc3).
Enforcement changes reconnect pooled clients; treat the window as potentially
disruptive. See [current official SSL behavior](https://supabase.com/docs/guides/platform/ssl-enforcement).

## Required inventory before requesting a cutover

Record only nonsecret driver/version, approved topology/port/mode, TLS parameter
names/values excluding credentials, CA artifact hash and actual absolute runtime
path, workload, responsible operator and evidence reference. Keep host/project/
account binding records private. Never copy a Sensitive URL into chat or Git.

| Client/workload | Evidence still needed |
| --- | --- |
| Deployed CRM Prisma API/login | Actual deployed strict options, packaged runtime CA path, exact current revision and cold/warm query proof |
| Notifications, scheduled/bulk flows | Confirm they share that same verified Prisma configuration; exercise representative bounded flows in an isolated staging equivalent |
| Operator backups/import/export/migration clients | Complete active-client inventory and strict verify-full/CA evidence; migration execution excluded |
| Installed Maintenance Runner | Installation and actual libpq/Prisma own-metadata/reconnect PASS on approved paths, old pair retained; broader live preflight/restore remains outside this result |
| New MCP reader/private runtime/publisher | Preserve separate identities and reviewed modes; reader remains NOLOGIN until CRM both-leg gate passes |

Current auth-free Node TLS1.3 transport probes passed on the approved Direct and
local application Transaction6543 routes, with the approved CA pin, chain and
hostname. No credentials/startup identity/SQL. They do not authenticate the
installed Prisma/libpq clients, attest Vercel's captured Sensitive input or prove
Pooler backend TLS. Retain the distinct observations and limitations.

## Concrete parameter preparation

For locked Prisma5.22 Rust connections, preserve the approved host, credentials,
database and unrelated settings, adding explicit `sslmode=require`,
`sslaccept=strict` and URL-encoded `sslcert` for the verified packaged CA path.
Existing public CA artifact is certs/supabase-prod-ca-2021.pem. Proposed Vercel
path /var/task/certs/supabase-prod-ca-2021.pem passed the standalone H1 runtime;
the actual deployed CRM function layout/options remain unattested. Confirm that
specific Linux CRM packaging before installation. Do not insert libpq
verify-full/sslrootcert parameters into a Prisma URL. Operator libpq retains
verify-full with the approved CA. Do not weaken trust or change endpoints.

Use pgbouncer=true only for the already tested Transaction6543 route; it is not
a TLS option. Session5432 publisher is separately operated with its existing
connection limit1. Do not raise limits to accommodate simultaneous probes. Reuse
accepted synthetic correct/wrong CA, hostname mismatch and no-downgrade tests;
rerun only if the driver/trust artifact/configuration changes.

## Sequential windows and rollback decisions

1. Isolated H1 hosted check and teardown PASS; reuse that evidence. Finish actual
   deployed-client and external-client inventory. Prepare a
   redacted exact client diff, previous deployment/environment revision and CA
   artifact reference. Unknown clients, unknown CA path or unreviewed Sensitive
   values mean STOP. This prerequisite is not yet complete.
2. Obtain separate authorization for that concrete client configuration release
   and only its necessary environment/deployment changes. Verify strict client
   TLS, login, scoped navigation, synthetic transaction/concurrency, notifications
   and pool reconnects before touching Enforcement. Keep MCP OFF and roles stable.
3. After client readiness, request a separate CRM Enforcement window, including
   expected pool reconnects and named rollback authority. Do not combine with
   role/compute/migration changes. Retain #56 protection in any release/rollback.
4. Record baseline, then an authorized operator toggles only the reviewed CRM
   setting. Reconnect and verify own backend TLS true through each used route,
   strict certificate checks, correct identity and cold/warm/transaction behavior.
   Monitor at5/15/30 minutes: /login200, authenticated scoped flows, no new
   P1001/P1011/P2024/EOF/auth errors, no growing pool wait/notification backlog and
   no sustained latency/error rise above the recorded baseline. Use synthetic
   writes only; no mutation of client records for smoke checks.
5. On failure freeze changes and classify client trust, pool reconnect or backend
   errors using safe codes. No password reset, alternative host, automatic
   rollback or accept_invalid_certs. Any previous configuration/deployment restore
   or Enforcement reversal needs its recorded separate operator authorization;
   preserve #56 and repeat health checks after recovery.
6. Only after both-leg proof reconcile the existing inert reader and finish its
   already authorized narrow login preparation. Preserve attempt markers; never
   replay completed private role installation. Independently verify actual LOGIN,
   role/grant envelope, tenant isolation and protected recovery. Then resume the
   Analytics-first, reduced-MCP-OFF sequence in the current operator report.

The provider documents that Enforcement controls both shared-Pooler TLS legs and
closes pooled connections when changed. This does not justify flipping the switch
before client inventory and explicit approval are complete.

Pre-change client readiness and post-change backend verification are separate.
Do not demand an early SSL toggle to obtain backend PASS: false remains the
recorded current baseline. Only a separately authorized Enforcement window may
change it, then reconnect and verify true. The pre-TLS deployment is not an
automatic fallback after Enforcement; its captured Sensitive values remain
unattested. Rebuilding an old SHA also picks up new project configuration and is
not restoration of the previous immutable deployment.

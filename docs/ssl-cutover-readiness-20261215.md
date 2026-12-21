# SSL Enforcement cutover plan — 2026-12-15, not executed

December21 update: the authorized NEW private Micro
`ubxqqhveaitnsdeicjva` now has Enforcement ON. Actual Prisma5.22 strict CA/hostname
Session5432 and Transaction6543 cold/warm reconnects PASS; each own PostgreSQL
backend reports TLS TRUE. Transaction mode uses pgbouncer=true; Session remains
the backup connection. Data API remains OFF after initial provider restore.
[Actual new-private evidence](evidence/mcp-private-store-20261221.json).
This closes the private-project both-leg rehearsal gate below. It does NOT attest
unreadable deployed CRM Sensitive values or authorize CRM Enforcement. CRM client
inventory, actual deployed CA path/configuration and an explicit cutover window
remain required. Working CRM configuration and installed Runner are unchanged.
The December15 maintenance banner below is historical; select a fresh window.
[Current release gates and permissions](production-release-20261221.md).

Production settings were read, never changed. Dashboard currently shows SSL
Enforcement OFF, shared pool size15 and max client connections200 (Nano).
Do not toggle SSL, save pooling settings, reset credentials, change endpoints,
modify Vercel variables or deploy as part of this preparation.

## Evidence and limits

Actual locked Prisma5.22 Rust engine tests on Windows PostgreSQL18.6 and Linux
PostgreSQL17.12/Node24 prove correct CA+SAN success, wrong CA and hostname mismatch
P1011 refusal, no plaintext downgrade, pooled warm/cold/transaction/concurrent
reads. The accept_invalid_certs negative control proves that encryption alone
does not establish server identity. See the existing security preparation report.

Existing approved local protected profiles were classified without outputting
credentials: Direct5432 and project-bound shared Pooler6543. Both local URLs lack
explicit sslmode/sslaccept/sslcert; this does NOT establish the deployed Vercel
value. A bounded pre-auth PostgreSQL SSLRequest+TLS handshake verified both actual
hostnames and trusted certificates with TLS1.3. No credentials/startup packet,
authenticated database session, SQL or new historical audit was used. Pooler
trust uses its legitimate public chain/system roots plus the existing CA;
Direct uses the existing configured CA. Fingerprints and host hashes are retained
locally as nonsecret evidence. The handshake is not a Prisma query or proof of
the pooler→database leg.

Vercel confirms Production DATABASE_URL is **Sensitive** and its value is not
readable. No secret export was attempted. Therefore exact deployed endpoint/mode,
strict options and deployed CA/runtime path remain unverified; owner may attest only those
nonsecret fields privately. Do not send a connection string/password/certificate.
Notification scheduling and ordinary API requests share the CRM Prisma runtime,
but background paths and all other operator/import/export/backup clients still
need a signed inventory. Maintenance Runner keeps its existing strict protected
Direct configuration and identity/CA guards.

## Additional actual runtime evidence - current result

Existing approved Direct5432 Prisma5.22 strict cold/warm read-only own-connection
metadata PASS at14:38UTC; backend TLS1.2 true. Earlier Pooler P2024/P1001 and TCP
availability failures were investigated without fallback or historical CRM queries.
At16:38UTC the SAME Pooler hostname/credentials passed cold/warm actual Prisma
transactions with explicit approved Supabase CA (fingerprint807025AD50D4ED219D2C9C7D299C004F824EB00CF7F65AFEF607D07B72E6CAFA).
The validated actual chain anchors at that root; native-root-only trust was
insufficient. Strict Node pre-auth TLS1.3 and libpq verify-full also pass.
[Sanitized client receipt](evidence/ssl-pooler-client-20261215.json).

No endpoint, credential, installed profile, Production URL/environment or TLS
setting changed. These queries read only own connection metadata, no CRM rows;
0 persistent writes. They are NOT a repeat historical audit or a proof of the
unreadable deployed Sensitive Vercel configuration. Public approved CA is now
pinned in certs/supabase-prod-ca-2021.pem and packaged in actual auth/MCP API
traces plus standalone output. No private key/profile copied.

Pooler to Postgres currently reports ssl=false while Enforcement is OFF. This is
consistent with [the provider explanation](https://supabase.com/kb/troubleshooting/pg_stat_ssl-shows-ssl-false-when-connecting-via-the-connection-pooler-59edc3).
Do not confuse it with client TLS. Enabling Enforcement changes/recycles pooled
connections; prove both legs/reconnect in the separately authorized empty private
project with synthetic data before any working CRM toggle. Current strict client
compatibility PASS does not make Enforcement GO or certify every deployed client.

## Concrete future client preparation

For this Rust Prisma connector, prepare the existing approved URL with explicit
`sslmode=require&sslaccept=strict&sslcert=<absolute packaged CA path>` using proper
URL encoding and preserving all unrelated parameters. Verify the deployed Linux
function includes that file and that the appropriate trust chain matches the
actual endpoint. Do not substitute libpq sslrootcert/verify-full flags into the
Prisma URL. The proposed Vercel Node path is /var/task/certs/supabase-prod-ca-2021.pem; confirm the actual absolute runtime path in approved staging before setting it, and verify any new private project CA rather than assuming it. Operator libpq clients retain their existing verify-full+CA profile.
Never select accept_invalid_certs, disable verification or switch to another host
as a recovery shortcut.

For existing shared transaction pooling, verify the approved mode/port, project
username binding and actual Supavisor version before choosing prepared-statement
options; `pgbouncer=true` is not a universal SSL flag. Keep Direct migration/
maintenance connections separate. Tune Prisma connection_limit/pool_timeout only
after staging load tests within the15-backend/200-client limits. Confirm cold
start, warm connection, interactive transaction, reconnect after pool recycle,
bounded bulk writes and the scheduled notification path in an approved staging
equivalent. A strict Node TLS handshake alone cannot satisfy that gate.

## Approval sequence and checks

1. Finish an owner-reviewed inventory with driver/version, existing topology,
   trust hashes, parameter names, staging evidence and responsible operator for
   EVERY client. Unknown clients or unreadable un-attested settings block cutover.
2. Separately approve any necessary client configuration/CA packaging release.
   Record exact previous environment version/deployment ID and trust artifact,
   prepare a concrete reversible diff, verify new clients BEFORE Enforcement.
   No such release or Vercel modification is executed here.
3. Choose a maintenance window avoiding Supabase's announced scheduled
   maintenance (dashboard banner currently displays15 Dec15:15–16:15; confirm
   its timezone before scheduling). Keep role changes out of that window.
4. With separate Production authorization, record pre-change baseline and one
   bounded aggregate TLS/client coverage check. Check HTTPS /login200, authenticated navigation, real login,
   tenant-scoped list/detail, a designated synthetic write/rollback or test
   entity, normal notification processing and pool/client utilization. Never
   mutate a real client merely for smoke verification.
5. Only after explicit operator approval enable SSL Enforcement. Expect pooler
   reconnections. Observe5/15/30-minute windows: HTTPS login must stay200, ordinary
   flows succeed, no new P1001/P1011/P2024/EOF or certificate errors, no growing
   pool wait/notification backlog and no sustained latency/error rise over the
   agreed baseline. Any failed critical flow or new TLS error stops rollout.
6. On failure freeze further changes and classify client→pooler versus backend
   TLS, CA path/hostname or pooling behavior using safe error codes. An authorized
   operator may restore the recorded previous client release/configuration, or
   separately approve reverting Enforcement when unavoidable. Record reconnect
   impact and repeat health checks. No automatic rollback or trust weakening.

Status: synthetic engine and actual Direct/Pooler strict Prisma client readiness PASS; **Enforcement
NO-GO** until deployed-client attestation, staging Prisma/pooler/backend evidence,
complete client inventory and explicit change-window authorization exist.

Official references: [Supabase SSL Enforcement](https://supabase.com/docs/guides/platform/ssl-enforcement),
[pooler TLS interpretation](https://supabase.com/kb/troubleshooting/pg_stat_ssl-shows-ssl-false-when-connecting-via-the-connection-pooler-59edc3),
[Prisma PostgreSQL options](https://www.prisma.io/docs/orm/v6/overview/databases/postgresql).

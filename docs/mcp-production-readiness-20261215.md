# Permanent MCP hosting preparation — no Production activation

## Proposed existing-infrastructure endpoint

Use the existing CRM Vercel project/primary domain, without DNS or a new server:

- MCP: `https://legalhubcrm.com/api/legalhub/mcp`
- Canonical issuer: `https://legalhubcrm.com/api/legalhub`
- AS discovery: `https://legalhubcrm.com/.well-known/oauth-authorization-server/api/legalhub`
- Resource discovery: `https://legalhubcrm.com/.well-known/oauth-protected-resource/api/legalhub/mcp`
- Real CRM login: `https://legalhubcrm.com/login`
- Owner controls: `https://legalhubcrm.com/settings/ai-connections`

These are prepared URLs, NOT a deployed/active MCP endpoint. Global integration
remains OFF; all new organizations start OFF. No private cloud store, keys,
roles, environment or deployment was created/changed. Accepted actual vendor
trial is preserved; no repeat vendor connection was performed in this cycle.

The Node Pages API adapter uses the existing Express/oidc-provider/MCP core.
Login, consent, OAuth and MCP share this origin. Alternate CRM aliases direct
management to the canonical origin; host-only login cookies are never forwarded
between domains. Fixed prefix and RFC discovery, exact callback URIs, S256,
resource/audience binding, strict Origin/CSRF and live current permissions remain.

Vercel provenance is bound to the existing project environment and a private
request-object marker set only by the adapter, not x-vercel-id or a supplied
proxy-secret header. Canonical Host/forwarded HTTPS are checked; incoming
forwarded authority is replaced before the library sees it. Trusted Vercel client
IP is purpose-HMACed for ingress limits, never logged. Actor/org quotas remain
durable/shared. No debug/query/error-body logging; Koa silent, Prisma log[] and
fixed error codes. Hosting configuration rejects verbose debug environments.
Platform request-log/retention/redaction must still be verified in approved
staging; a local application test is not a Vercel log-audit or hosted deployment.

## Private storage and keys

Keep the hard separate-database requirement. Do not silently substitute schemas
inside the CRM database or use CRM admin credentials. Prefer an already available
dedicated private PostgreSQL database; none has been verified available. The
fallback proposal is an additional private Supabase project on the existing
provider, pending cost/provisioning approval. Disable its Data API exposure and
keep analytics_private/mcp_private outside exposed schemas. Managed defaults,
PUBLIC and Data API roles must have no access; RLS is enabled AND forced.

Review-only bootstrap SQL: `scripts/security/mcp-private-store.sql`, plus the
column-only CRM reader profile in `mcp-crm-reader.sql`. No application DDL.

| Identity | Scope |
|---|---|
| CRM Analytics reader | Only required columns on7 CRM tables; no passwords/names/money/messages, writes, sequences, DDL, ownership or memberships |
| MCP private runtime | Release SELECT only; artifact lifecycle; quotas; organization consent/control; connection INSERT/revoke-only UPDATE; audit INSERT only |
| One-time publisher | Release SELECT/INSERT and Analytics quotas only; no grant/CRM write access; credentials absent from web environment |
| Operator retention/backup | Separate reviewed identity/procedure; never deletes/recomputes immutable releases to regain eligibility |

Connection user/org/client/session/expiry fields cannot be updated by runtime.
RLS permits revocation only from unrevoked→revoked, preventing resurrection even
through its SQL login. Expired one-hour connections do not consume the20-active
budget indefinitely. OAuth artifacts use a versioned AES256-GCM envelope bound
by AAD to model+hashed record key; swapped rows/models or wrong keys refuse.
No silent legacy-cipher fallback. No Production grants exist to migrate.

Persistent RSA signing JWKs, cookie key ring and32-byte artifact key belong in
server-only Vercel Sensitive environment and protected recovery material outside
git/database backups. Never NEXT_PUBLIC, dynamically generated on startup or AI
provider keys. Strict CA/hostname TLS for both databases is mandatory; the
approved manifest binds database target digests and actual role names. Runtime
checks no superuser/admin memberships/ownership-level schema capabilities and
verifies physical separation; failures have no fallback. Pool sizes are2 per
client/instance with5-second bounded connection waits,3-second query/500ms lock
budgets; staging concurrency must fit existing pooler/backend/client limits.

## Consent, publication and recovery

Server-private deployment manifest is hash-bound and contains only approved
pilot organizations, owner consent references, preregistered public clients and
private per-org immutable-release hashes. Never expose those hashes to models.
An owner must acknowledge external sharing in real CRM settings; an admin cannot
enable a pilot. The receipt and control actions are recorded in private audit.
Normal OAuth separately identifies user/org/client and requests explicit bounded
background read access. Current owner/admin role/session/org permissions are
rechecked for every tool request; tenant is not model-selectable.

Production never computes a new release on a tool request. A separate approved
publisher prepares the initial v2 bundle; the runtime only serves the exact
prepublished canonical hash. Missing/mismatched data after partial restoration
fails closed. Restoring an old private backup must first disable integrations,
revoke ALL connections and rotate artifact/cookie/signing keys; verify every
release against the external protected pin manifest before fresh owner consent.
Never reopen restored revoked grants or regenerate missing disclosures.

Proposed retention: expired artifacts/old quota buckets in bounded daily batches;
safe tool/control audit30 days and revoked/expired connections30 days; consent
evidence retention needs an approved operator policy. Immutable disclosures and
their recovery anchors are retained. These are preparation choices, no active
retention scheduler or paid log service. Restore rehearsal and key recovery are
hosting gates before any client data is transferred.

## Cost estimate (USD/month, taxes/overages excluded)

- Existing eligible Vercel plan/domain: no extra fixed MCP server/domain charge.
  At10000 protocol requests/month,0.1s active CPU and1s at1GB/request, list-price
  compute is roughly$0.04 CPU+$0.03 memory+$0.01 invocations before credits/other
  charges. This is a workload estimate, not guaranteed marginal billing/capacity.
- Additional Supabase private project: from$10/month on an existing paid plan.
  If a Free organization must become Pro for two Micro projects, estimate$35/month
  total ($25 base/one included project plus$10 additional). Account billing/credits
  must be confirmed before purchasing; the current connector inventory does not
  establish the CRM organization's billing plan or an unused private database.
- If Vercel also needs a commercial plan, Pro starts$20/month; no upgrade is made.
  Hobby is not the proposed commercial hosting plan. Free Supabase's inactivity
  pausing/no included daily backups makes it unsuitable as the default permanent
  grant/disclosure store. Existing-provider reuse is preferred, not a new vendor.
- Model API cost in CRM:$0, because it never calls models. Users' existing
  ChatGPT/Claude subscriptions remain their own; no paid subscription is changed.

Sources checked2026-12-15: [Supabase pricing](https://supabase.com/pricing),
[Vercel pricing](https://vercel.com/pricing),
[Vercel system provenance](https://vercel.com/docs/environment-variables/system-environment-variables),
[Vercel forwarded headers](https://vercel.com/docs/headers/request-headers).

## Isolated verification and remaining gates

New built-Next adapter QA uses actual password login, owner acknowledgement,
separate restricted PostgreSQL logins, public discovery/OAuth/PKCE, both tools
on artificial A10/B5, restart persistence, immutable-pin failure, isolation and
revocation. This is an SDK integration regression necessitated by new hosting
code, not a repeat or replacement of the accepted actual ChatGPT/Claude trial.
Artifact substitution and existing OAuth/role/session/concurrency regressions
also run. Deployment artifacts are checked to exclude private QA/env files.
Exact final HEAD/CI is recorded on Draft35.

Remaining hosting gates: approve/provision the separate store and narrow roles,
protected persistent keys/manifest/recovery, staging Vercel ingress/log/TLS/pool
validation and restore rehearsal; approve release and one named pilot with its
owner's explicit provider/account/data-retention consent. Production and directory
publication remain disabled. Variant A only, no AI chat/analyst UI/model calls.

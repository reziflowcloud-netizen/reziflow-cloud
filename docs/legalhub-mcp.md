# LegalHub MCP — dependent synthetic Draft

Current acceptance status2026-12-15: real ChatGPT/A10 and Claude/B5, both tools,
isolation and revocation PASS; the temporary environment is stopped.
See [completion report and server receipts](mcp-completion-20261215.md).

Exclusive architecture: ChatGPT / Claude → LegalHub MCP → unified Analytics
service. This branch depends on Analytics PR #34 (999fb4ed78d738ce9bd9ffcaef18f802395a3f19),
which contains released main 3bfbb18f0af614d6849667308f046679eb95000e.
No AI chat, analyst interface, provider API keys, model calls, Production
endpoint, paid service or Production storage is introduced.

## Implemented

- Official MCP SDK server2.5.0/node2.1.2 Streamable HTTP, stateless JSON responses.
  analytics_catalog and analytics_summary have strict Zod4.6.7 inputs/outputs,
  fixed category allowlists, read-only/idempotent annotations and 32KiB outputs.
- oidc-provider9.16.1 implements authorization-code OAuth, PKCE S256 (required),
  discovery, RFC9207 issuer responses, resource indicators, opaque access tokens,
  rotating refresh tokens, replay handling and revocation. Express5.3.0 hosts it.
  Exact preregistered clients are supported; DCR/CIMD and client_credentials are
  disabled. There is no custom code/token exchange implementation.
- Consent identifies the configured client, signed-in User and Organization.
  Existing CRM session JWT plus live DB role/session/org checks provide identity;
  the caller cannot select a tenant. Login returns only to a validated same-origin
  consent path. Interaction-bound, single-use CSRF plus exact Origin protects consent.
- Durable Connection binds random account subject to user/org/client/session.
  Each HTTP request and tool call rechecks current owner/admin membership,
  restrictedAccess, sessionVersion, active organization and organization opt-in.
  Checks repeat after Analytics computation. Disable revokes all connections;
  enabling again cannot resurrect them. CRM revocation affects only the user's
  own same-tenant connection; organization disable is available to owner/admin.
- Per-org private-store locks serialize tool calls against disable/revoke, so a
  finished revoke precedes denial of subsequent calls. Already executing reads
  may finish before revoke returns; no system can recall previously delivered data.
- Access lifetime300s, code60s, refresh/grant/session3600s, interaction300s.
  Private artifacts have SHA256 lookup IDs, AES256-GCM encrypted payloads and
  single-use atomic consumption. No bearer token in URL, journal or CRM response.
  Keys/cookie signing material are persistent operator inputs, never generated
  automatically at server startup. A test-only generator refuses overwrite.
- Shared limits: ingress240/IP/minute (hashed scope), MCP60/user/minute and
  120/org/minute, Analytics30/user/minute and120/org/minute, settings20/user/minute,
  max20 active connections/user. Lock500ms, bounded query/transaction/pool waits.
  Journal contains only hashed connection, fixed operation/outcome, timestamp.
- Global switch defaults OFF; each organization defaults OFF. Draft runtime
  additionally requires synthetic mode and explicit loopback QA databases.
  Minimal CRM settings list/revoke personal connections and disable organization;
  RU/UK/PL. No integration controls appear by default.

## Private storage and permissions

Analytics Release/Quota and MCP Organization/Connection/Artifact/Quota/Journal
belong in a dedicated private database, checked distinct from CRM. Product code
contains no DDL. `tests/setup-mcp.mjs` provisions disposable QA tables only.
Do not run it using Production credentials. Releases need SELECT/INSERT only;
MCP tables need explicit SELECT/INSERT/UPDATE/DELETE as their lifecycle requires,
Journal INSERT (operator review SELECT), sequence USAGE; no CRM writes/DDL.
No table belongs in Supabase public API schemas or an anonymous-access policy.
Before hosted deployment, review narrow roles, key rotation/re-encryption,
private backups, and operator retention: expired artifacts/quota buckets daily,
safe journal30 days, revoked connections30 days; immutable releases cannot be
deleted/recomputed to bypass privacy. No retention worker or Production store
has been provisioned; these remain hosting gates.

## Official compatibility review — checked 2026-12-14

[OpenAI authentication](https://developers.openai.com/plugins/build/auth)
requires protected-resource discovery, OAuth discovery, S256 and resource/audience
binding. Preregistered clients are supported. Copy the exact callback shown by
the connection manager; stable issuer-aware and callback-ID forms differ.
Directory publishing also needs submission metadata/review; this Draft is not submitted.

[Anthropic authentication](https://claude.com/docs/connectors/building/authentication)
uses a401 challenge and first authorization server; supports preregistered
credentials/custom connectors. Web/Desktop uses
`https://claude.ai/api/mcp/auth_callback`; Claude Code has a different loopback/CIMD
flow, which this Draft does not claim to support. Endpoint budgets10s, refresh30s.

[MCP authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization)
and [SDK guidance](https://ts.sdk.modelcontextprotocol.io/v2/troubleshooting)
separate resource-server validation from the authorization server. This is why
OAuth uses oidc-provider instead of the SDK's legacy authorization-server helpers.
Requirements must be rechecked immediately before a real client trial/submission.

## First ChatGPT / Claude connection: concrete synthetic-only plan

1. Keep Production switches and public endpoint absent. Review this Draft and
   privacy v2 first. Reproduce CI on two fresh loopback databases with all CRM
   migrations, then tests/setup-mcp.mjs; all fixtures are invented, @example.test.
2. `node scripts/prepare-mcp-synthetic.mjs` creates ignored local keys/config;
   protect its file ACL and keep it outside shared evidence. Supply explicit QA
   DATABASE_URL, MCP_PRIVATE_DATABASE_URL, matching synthetic CRM JWT_SECRET;
   global MCP_ENABLED=true and MCP_DATA_MODE=synthetic only for this environment.
   `node scripts/mcp-synthetic.mjs` binds127.0.0.1:3120 by default. Local test client
   callbacks are preregistered at127.0.0.1:19091/callback. No public tunnel is started.
3. Before an actual vendor trial, obtain separate approval for one temporary
   HTTPS synthetic hostname/reverse proxy and isolated host. No new paid service
   or Production storage. Proxy /mcp, /oauth, /.well-known and /consent to the
   dedicated server; /login and CRM/settings to synthetic Next.js on the SAME
   origin so host-only CRM cookies work. Set canonical issuer/CRM origin, private
   signing/cookie keys and strict DB trust. Review ingress/proxy timeout/log
   redaction; never log auth URLs, request bodies, cookies or headers. Draft
   loopback restrictions require a reviewed hosting adaptation for remote DBs.
4. ChatGPT: use a test account's current developer/custom MCP connection flow;
   register its exact displayed redirect URI and client identity server-side
   (no wildcards), choose predefined OAuth client, then sign into synthetic CRM,
   enable that synthetic org and give explicit consent. Claude: add custom
   connector with a separate preregistered OAuth client and exact web callback;
   follow its OAuth consent. These are LegalHub OAuth client credentials, never
   OpenAI/Anthropic model API keys. Do not send secrets through chat/PRs.
5. In each account run catalog and November2026 summary: OrgA10 leads, OrgB5;
   verify population labels/suppression, request a foreign-tenant argument and
   confirm schema rejection. Test disconnect/reconnect, downgrade role and
   organization disable. Revoke in CRM while calling tools and confirm denial
   after revoke completes. Record only synthetic expected values and statuses.
6. Disable both synthetic orgs, revoke grants, remove temporary HTTPS exposure,
   dispose synthetic stores/keys through the owner's approved lifecycle. No
   real tenant pilot or directory submission until separate security/privacy
   review, storage/hosting approval and vendor compatibility evidence.

## Evidence and limits

`mcp-e2e.yml` uses Node24, PostgreSQL17.12 and real HTTP/SDK clients, two separate
databases, seeded CRM identities and actual session signatures. It tests OAuth
authorization/consent/code/PKCE exchange, tools, refresh rotation, code replay,
foreign client/audience, expiry/revocation, CSRF/Origin, strict schemas, role/session/
org changes, parallel requests and default-off behavior. This is a complete OAuth
test starting with valid synthetic CRM sessions; it does not pretend that the
synthetic protocol clients are the hosted ChatGPT/Claude applications. Existing
password login and external vendor UIs are not exercised by that protocol suite.
Actual vendor connection remains gated by the temporary HTTPS host and precise
client registration, not by an unreported Production deployment.

# Separate Node 24 serving handlers

Build from a clean checkout using the pinned commands in .github/workflows/mcp-durable.yml.
The outputs under serving/out are independent server entry modules with separate package manifests.
Use the CRM application's generated Prisma client for crm only. Package mcp with its own
generated-private directory including the native engine for the target runtime, its listed
dependencies and public CA only. Never copy the checkout, CRM client or CRM environment into
the worker. The replacement build changes the exported revision identity only.

## Issue 57 /8046727109 • final pilot path (OFF)

Follow review/release.md. This supersedes periodic receipts, the separate CRM
installer and older admission notes. Existing OAuth lifetimes remain unchanged.

## Historical TestRezidents candidate #91 (supersedes earlier admission notes)

OFF. Default admission still rejects memberships. The private-only exception
requires TestRezidents.private.v1 with two independent signatures (pilot.mjs).
The trusted manager could regrant access. No such exception applies to CRM.
Two common transaction slots precede protected private work across revisions.
Keep tenant serialization, direct role limit 2 and one connection per worker.
Busy requests can fail with 503. Never replay a POST. Neither slots nor role
limits guarantee a bound on physical connections. Retire nonparticipating
revisions before serving. Keep #88 OFF.

Installation after separate authorization:

1. Obtain a platform-provisioned standalone CRM installer with no managed
   incoming edge, no memberships, LOGIN CREATEROLE, no superuser, BYPASSRLS,
   CREATEDB or replication. Require CREATE on database, pg_control_system and
   only the identity columns checked in review/target.sql. A managed child
   retains a management edge. Stop if unavailable. Rehearse review/install.sql
   and rollback.sql with exact independent pins before any live operation.
   Use schema bridge and the dedicated authority for the CRM decision path.
2. Separately approve the pinned personal admin, two client registrations and
   callbacks, synthetic projection digest, k=5 and complementary suppression.
   Publish under maintenance, disable publisher login and verify zero sessions.
3. Independently provision public verification roots in release-anchors.mjs.
   Build immutable handlers without review flags. Obtain release and custody
   receipts from separate external controls per pilot.mjs. Bind commit, artifact,
   deployment, environment, role OIDs, physical DB targets, opaque versions and
   complete input inventories (including shared, build and integration sources).
   Verify TLS destinations and session identities independently for every pool.
   Audit retrieval and impersonation rights. Re-provision untraceable inputs
   only on approval. Application claims alone are insufficient. CI signatures
   are loopback only. Follow review/rotation.md for external signing and atomic
   pickup without replacing workers. See review/routes.md for split packaging
   and review/native.md for the unapproved alternative CRM trust boundary.
4. Require start(input).preflight() on the exact artifact and a matching
   signed CRM decision. Keep external traffic disabled until separate approval.
   Collect distinct consent per client, test tools and independent revocation.

Rollback: block ingress and disable both handlers, revoke grants, drain workers,
verify no sessions and matching pins, quarantine bridge via reviewed rollback
only if unchanged. Preserve data, evidence and the previous OFF deployment.
On drift stop for operator review. No automatic live rollback.

## Integration contract

- CRM Node request handler on the existing login origin at /bridge and /decision.
  Preserve the original URL and raw body. Login and its host-only auth-token cookie stay here.
  MCP_AUTHORITY_ENABLED must explicitly equal true. AUTHORITY_CONFIG contains config, signing
  (authority Ed25519 private PEM) and peer (worker public PEM). JWT_SECRET belongs only to CRM.
  AUTHORITY_DATABASE_URL is an explicit, limited connection. The reviewed installation candidate in state.sql
  is locked to bridge_disposable. Use schema=bridge for the identity views. The runtime
  has no base-table grants. The installer owns the views and must be trusted.
  Pass authority, actor and tenant as psql variables. Require a dedicated role, no active
  sessions or role memberships, no broad database rights and no shared default grants.
  The old disposable-only setup now lives in tests/durable. Only bridge needs state DML. Identity
  reads need User id, organizationId, sessionVersion, role, restrictedAccess plus Organization
  id and status. Password access in the harness is for login setup only. Do not mount a new
  password endpoint. No implicit database fallback.
- MCP Node request handler on a distinct host at /api/legalhub/* with unparsed body and
  original path. MCP_ENABLED must explicitly equal true. MCP_SERVING_CONFIG contains config,
  signing (worker private PEM), authority (authority public PEM), persistent cookie keys
  in cookies, provider jwks, store encryption key in encryption, privateUrl and attestation.
  Private URL requires strict TLS, one client slot and bounded timeouts. Never place secrets
  in build inputs or logs. Direct HTTPS and exact canonical forwarded host/protocol on a
  trusted Vercel boundary are separate paths. Only direct HTTPS was exercised here.
- Shared config includes enabled, issuer, crmOrigin, pin (organizationId and id), aligned
  clients and exact callbacks, consent reference and synthetic release digest. Scope binds
  issuer, resource/audience, authority, user, tenant, clients, callbacks, consent and release.
  No publisher runs during serving. This build accepts only the synthetic projection.
- Keep both flags absent and routes unmounted until separately approved. No hosting or
  database settings are changed by the build. Disable both routes first for rollback.

## Limits of the evidence

The private transaction runs checkSession(private) before data operations. Runtime role
and publisher must have zero membership edges in either direction, including managed ADMIN.
Runtime requires LOGIN, NOINHERIT, no elevated attributes, exactly two slots, matching
physical target, server capacity and TLS. Effective column, destructive, sequence and DDL
rights are checked. All eight private tables require forced RLS and non-ownership.
Publisher must be NOLOGIN, NOINHERIT, unprivileged, limited to one and have no sessions.
No reader or web-auth profile is opened in MCP. The CRM uses its own existing session
verifier and fresh authorization. Its separate state privileges need operator review.
The direct-reader and loopback fixtures retain their own admission restrictions.

The TCP test gate refuses excess sockets before dialing a backend. It is not shipped.
A hosted equivalent must cap the aggregate for the private principal/database at two
including idle across all routes, revisions, regions and failover, with no bypass,
bounded refusal and recovery. A per-instance pool, role limit, or nominal pool size alone
does not establish this. Verify end-to-end TLS, role identity, transaction affinity and
the above ACL checks on the actual route before enabling. No hosted guarantee inferred.
CI measures startup through shutdown using server connection logs and an idle-peer probe.
Its synthetic browser uses an existing signed CRM session and local callback. It does
not exercise a vendor account, public deployment or live login.

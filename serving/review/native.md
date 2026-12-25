# CRM decision boundary review, Issue 57 / 8046251311

## Installer

The default installer remains blocked. [Supabase managed roles](https://supabase.com/docs/guides/database/postgres/roles-superuser)
do not provide customer superuser access. [PostgreSQL role attributes](https://www.postgresql.org/docs/17/role-attributes.html)
describe the automatic ADMIN grant to a non-superuser creator and why that
creator cannot remove the bootstrap grant. A role created by the same manager
still fails target.sql. Disabling SET or INHERIT is insufficient. Neither
a self-service root installer nor a commitment from the provider to provision
one independently has been established. Provider-side independent provisioning
and pin verification remain the only identified route to the original installer.
No managed service was queried.

## Conditional alternative

native.mjs is an isolated review module. Neither handler imports it. It makes
no changes to CRM schema, grants, normal login or the released OAuth flow.

* CRM uses the native verifyToken primitive and an existing nonadministrative
  application session, on its own origin only. Each signed request checks the
  pinned user, tenant, active status, admin role, restricted flag and session
  version under a read-only transaction. Supplied credentials with privileged
  attributes or membership paths are refused. CRM signs a fresh decision for
  exactly one challenge. The CRM cookie and JWT key never go to MCP.
* MCP receives a signed response only. The client, action, scope, user, tenant,
  challenge and consent revision are bound by the protocol. Inside the private
  organizational lock, one unique Artifact receipt and one Connection are
  committed together. A duplicate interaction cannot create another grant.
  A protected callback uses that same private transaction after a fresh CRM
  decision for the active grant. Revocation shares the organizational lock.
  CRM never writes to the ledger. No distributed write transaction is implied.
  Expired receipts require the existing restricted operator retention process.
* tests/managed/native.sh uses two disposable PostgreSQL clusters with
  private Unix sockets, the real Prisma queries and private schema. The test
  controller simulates a verified session and a same-origin confirmation,
  two independent keys and two competing private clients. It tests denial
  on demo, cross-tenant, stale session, role, access or status changes,
  management-edge drift, mixed replies, replay and revocation, including
  rollback after an injected operation failure. The harness shares one
  process. It cannot establish physical secret custody or HTTPS routing.

## Required owner decision before adoption

Approve the existing CRM application as the identity decision authority for
this single synthetic pilot, conditional on independent proof of a restricted
runtime and isolated signing key. This gives that application the power to
assert current eligibility. A compromised CRM runtime could sign false
decisions. An administrative or unverified CRM connection still blocks this
route. No private management exception transfers to CRM. Rejecting that
trust boundary leaves the original installer prerequisite in force.

After approval, separately review and wire the native session and CSRF form
to a fresh POST challenge (three-second signed round trip, never include
human reading time), verify independent deployment, target and role receipts,
and integrate the existing two-slot private facade, consent, quota, audit,
OAuth grant binding and revocation. Test HTTPS, cookie handling and actual
client callbacks before enabling traffic. The isolated proof neither mounts
routes nor replaces the default bridge. Rollback before adoption requires no
database action. Following any future adoption stop ingress, revoke grants
and preserve the ledger and prior OFF artifact.

# Isolated deployment review for #57

These files are outside both serving entry points. No live execution or trust root
is authorized. Keep #88 OFF and the #89 disposable-only scripts unchanged.

## Bridge installation boundary

1. A separate reviewer must approve the database, trusted installer, actor,
   organization, grantor, new role name and rollback window. Verify the signed-in
   operator, strict TLS and physical target independently. Never derive live pins
   by querying the connection about to be modified. The fixture derives them only
   because it owns a new disposable cluster.
2. The target parameter is the lowercase SHA-256 of UTF-8 PostgreSQL jsonb array
   text. In order, all elements are strings: system identifier, database name,
   database OID, installer name and OID, public User and Organization relation
   OIDs, authority role name, actor ID, tenant ID and bootstrap grantor OID.
   The digest prevents accidental misdirection. It does not authenticate a DBA.
   Supply target, grantor, authority, actor and tenant via psql variables with
   startup files disabled. Never log the arguments. Require PostgreSQL 16+,
   an independent non-superuser CREATEROLE installer with CREATE on this
   database, access to pg_control_system and SELECT only on the identity columns.
   No implicit trust of a shared CRM administrator. Do not remove existing
   privileges or memberships merely to pass the guards.
3. install.sql runs in one transaction. It creates exactly one passwordless
   LOGIN role (no password credential provisioned), one bridge schema, two
   security-barrier views, the state table, indexes, forced RLS policy and
   installation record. No public CRM table writes or grants. No existing role
   edits. Review authentication rules before any use. The role may read only
   the pinned identity through the views. scopeOf and withPilotEligibility still
   enforce demo exclusion and fresh eligibility. Use schema=bridge for Prisma.
   Confirm no inherited PUBLIC privileges, unsafe routines or alternate access
   before provisioning credentials. Conflicting schemas, identities, active
   sessions and excess grants stop the transaction.
4. For rollback stop all consumers and retire credentials first. Use rollback.sql
   with the same independent pins. Check the original installation OIDs, role
   shape and sole creation edge, lock state, revoke access, remove its policy,
   quarantine the schema as bridge_retired and drop only the created role.
   An unexpected dependency aborts the transaction. No CASCADE or state deletion.
   The archive remains under the installer for separate retention review.
   A new install is blocked until that archive has been handled independently.
   No automatic replay of archived consent.

## Private role review

The separate review path accepts only a fresh challenge-bound Ed25519 statement
from an independently anchored control plane. The trust key, expected target
and challenge must never be supplied by an MCP request, workload environment
or the database being checked. The test controller is the sole simulated issuer.
There is no production issuer configured. A signed custody assertion is only
as good as the external operator evidence that supports it. Any shared CRM
administrator or missing evidence means refusal.

Require matching physical cluster, database and role identities, bootstrap
grantor, one ADMIN-only edge per role, no other edges touching these roles or
the control principal, no SET or INHERIT path, no callable private security
definers and all existing backend checks. The publisher must still be NOLOGIN
and disconnected. A catalog snapshot cannot eliminate the administrator's
ability to regrant privileges later or guarantee that admin credentials are
inaccessible to workloads. Independent secret custody and change monitoring
remain essential. This review function is excluded from the built MCP handler.

## Direct capacity

The pressure test uses short-lived workers with one TLS session each directly
to PostgreSQL, including idle overlap, concurrent cold arrivals and recovery.
It counts authorized sessions excluding failed starts by server session ID.
A refused arrival can consume connection setup resources before rejection.
The per-role limit does not provide pre-allocation admission, fairness or
a hard global fleet guarantee. Require a provider-supported non-bypassable
shared cap or equivalent independently established upstream admission across
regions and revisions before rollout. Do not lower a shared project-wide pool.
The server maximum minus reserves is not measured spare capacity.

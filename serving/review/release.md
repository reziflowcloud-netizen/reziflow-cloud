# Issue 57 /8046727109 • TestRezidents only

This replaces the rotation schedule and the separate CRM installer for the
pilot. Keep #88 and the ordinary strict mode intact. No periodic signatures.
No CRM schema change. No hosted authorization follows from a fixture PASS.

## Ordered release after explicit authorization

1. Record both current alias targets and settings for rollback. Verify the
   actual CRM login origin, the dedicated MCP origin, the TestRezidents
   organization and the unique personal admin privately. Confirm the month
   and synthetic-only scope before extracting anything. Stop if real data
   could enter the pilot. Preserve the existing demo. Keep traffic closed.
2. Independently confirm the nonadministrative CRM application connection,
   role and DB identity, no management edges, only intended runtime access,
   separate CRM signing material and no privileged credentials accessible
   to either workload. The two CRM endpoints need the existing session
   verifier and a dedicated signing key. Never substitute a DB administrator.
   No private trust exception applies to CRM. Stop on missing evidence.
3. On legalhub-mcp-private use review/receipts.sql once, with a SELECT-only
   runtime on this table and separate INSERT-only operator. No UPDATE.
   Under maintenance publish only the approved synthetic projection
   (synthetic-projection-v2, digest of ['synthetic', org, bundle]), using
   the existing protected Analytics service, k=5 and complementary suppression.
   Verify ledger consent pins. Restore any temporary reader to NOLOGIN.
   Publisher NOLOGIN and zero sessions required before service.
4. Build from the reviewed checkout following testrezidents.yml with the
   target Linux Prisma engine. Use node serving/build.mjs --release-roots
   with distinct public Ed25519 PEM keys release and custody on stdin.
   For synthetic TestRezidents only, authorization 8048402319 allows one
   trusted operator to hold both separate protected keys. Check release
   and custody facts separately. This does not provide two-person control. Never use --isolated-review or CI keys for release.
   Package each handler using pack(emptyRoot,'serving/out',side,publicCA).
   Preserve the CRM login app, include only /bridge on CRM and host
   /session and /decision on the isolated authority, include the login continuation fix. Use the exact CA path
   for the function. For Session 5432 pin the private transport, username
   role.PROJECTREF, route hash and CA digest. Verify actual TLS and role.
5. Pre-register two public PKCE clients with exact callbacks obtained on
   their respective screens. Pin issuer ending /api/legalhub and the same
   scope on both handlers. Configure only side-specific sensitive values.
   No CRM or operator credentials on MCP. Keep public ingress closed while
   assigning IDs. With flags OFF the handlers return 404. The enabled MCP
   deployment without its receipt fails closed. Never reuse an earlier ID.
6. Verify immutable bytes, effective environment and project assignments,
   control-plane permissions and secret versions independently at release.
   Use the strict release and custody schemas in pilot.mjs, approved-release
   mode and actual issuance times. Sign each statement once
   with issue() in delivery.mjs. Deliver the linked pair once via deliver()
   after assignment of the exact ID. Do not copy application self-claims.
   Check the installation, backend graph and CRM witness before admitting
   traffic. A new deployment or binding needs fresh approval. Revoke a
   compromised deployment immediately. No scheduled signer or expiry job.
7. Test on the real origins, check discovery, issuer and callbacks, then
   log in personally on CRM, connect each client separately and compare
   both tools to the approved month and allow journal. OAuth remains
   300 seconds for access. Rotate on refresh with 90 days of inactivity
   and an absolute 365-day consent limit. Apply long-session.sql only on
   the dedicated private store before first consent. To reverse, restore
   the one-hour default and revoke the pilot grants. Do not promise
   indefinite background access. Leave both connected only on success.

Rollback: block ingress first, turn both handlers OFF, revoke just the pilot
connections with the private store, restore previous aliases and settings,
drain workers, restore temporary login restrictions and preserve snapshots,
audit, immutable rows and prior deployments. Do not roll back CRM data.
No storage-delivery rerun. No use of other tenants, Stripe or new services.

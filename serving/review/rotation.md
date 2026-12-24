# Paired receipt rotation • 8046251311

The release stays OFF. No live signing service or new subscription is assumed.
An existing private PostgreSQL connection carries a single signed pair. Never
change the worker environment to rotate it. No provider API token in the worker.
[Environment edits apply to later deployments](https://vercel.com/docs/environment-variables/managing-environment-variables).
See routes.md for the exact-name inventory and unresolved platform facts.

## Before installation

1. Obtain two independently controlled Ed25519 public keys. Review and pin
   only their public PEM values as releaseAnchors = {release,custody} in
   serving/release-anchors.mjs. Null intentionally disables this path. Build
   with serving/build.mjs without test flags. Keep the two signing keys, DB
   delivery identity and operator credentials outside both artifacts and CI.
   Key changes require a new reviewed build. Interval rotation does not.
2. On separate approval install receipts.sql in the pinned private store only,
   with the existing private runtime as reader and a separate INSERT-only
   delivery identity as writer. Neither workload can issue, update or delete
   receipts. The writer must have no other store access or role inheritance.
   Require verified TLS and protected parameter handling, disable statement
   and parameter capture, and audit only status, epoch and artifact digest.
   Do not grant the maintenance publisher or CRM access to this channel.
3. Stage a single deployment after approval with static pilot policy, versions,
   config, attestation and bound runtime material, **without proof**. Keep
   ingress blocked. Disabled returns 404. A future enabled deployment with
   no pair returns 503. Obtain its actual project and deployment identifiers
   independently. No replacement is needed upon receipt delivery.

## External controls and ten-minute schedule

* Release authority verifies exact checkout, dependencies, complete package
  and route hashes, platform assignment, tenant, admin, consent, clients,
  approved synthetic release, version references and physical target graph.
  Construct the strict release statement from serving/pilot.mjs. Call
  issue(statement, releaseKeyHandle) in delivery.mjs in that authority alone.
* Custody authority independently verifies the release signature and checks
  the actual effective role, DB route and TLS for each pool, operator access,
  audit receipts for immutable secret versions, effective inputs and CRM
  witness. Use independent provisioning records for the binding digests,
  never a digest supplied solely by a worker. Bind releaseDigest to the
  exact release body using protocol.digest. Call issue(custody, custodyKeyHandle)
  in this second authority alone. The helper signs a preapproved statement.
  It cannot replace either source of truth or authorize arbitrary requests.
* Deliver only the resulting pair and public verification keys to
  deliver(writer, pair, roots) with a parameterized Prisma client. The
  deliverer checks signatures and linkage, then inserts both in one statement.
  No upsert, partial write or automatic retry. On ambiguous result reconcile
  independently. No secrets, tokens, private keys or raw configuration in
  the packet. Never log the packet.
* For UTC interval n = floor(unix milliseconds / 600000), issue each statement
  with epoch n, actual issued time, mode approved-release and expiry at
  (n+1)*600000. Start two minutes before the boundary with fresh evidence.
  Maximum TTL remains 900000 ms. Never future-date or pre-sign distant
  intervals. Issue only one pair per deployment and interval. A missed window
  fails closed until a valid pair is available. If an invalid row occupies
  the key, wait for the next window. Do not edit the existing row.
* The handler reads the exact current row under a shared slot per request.
  Live DB time must agree on the interval. Cold instances reject prior epochs.
  Warm instances refuse same-epoch mutation and regression, verify a new
  pair and run preflight before swapping the app reference. Each request
  sees a single pair. No stale fallback. Check expiry inside protected work.
  Keep system clocks synchronized. Budget one extra DB transaction per
  request plus first-use preflight. Bound storage through separately reviewed
  operator archival of expired epochs only. No cleanup grant for workloads.

## Evidence boundary and rollback

GitHub checkout and build results, isolated full package hashes, prior OFF
scope and existing managed-role findings are available. No verified hosted
assignment for these bytes, full runtime inventory, custody audit trail,
external signers, renewable evidence feed or operator schedule exists in this
task. Do not substitute GitHub logs for platform/secret custody. The clock
test uses disposable keys in one external controller, a separate unprivileged
worker, actual handler, loopback HTTP and private PostgreSQL TLS. Its controlled
time replaces the DB wall-clock comparison only in the isolated test build.
GET bridge 200 and unauthenticated POST 401 demonstrate admission, not login.

Stop ingress first, disable both handlers, revoke access grants, drain workers,
stop issuance, preserve the ledger and prior OFF package. Do not rely on expiry
for emergency shutdown. Do not restore prior pairs, remove data or activate
the alternate CRM module. See native.md for the separate owner decision.

# Analytics privacy review and refresh readiness

Current v2 immutable organization bundle remains unchanged: k=5, whole-family
suppression, cross-month/outside-window guards, no CRM writes and no automatic
refresh. A fresh query is not fresh data: asOf remains the first admitted release.
No new privacy mechanism, publisher, storage, scheduler or API was activated.

## Recovery/disclosure hardening prepared

Hosted mode must never regenerate a missing release after a partial/older backup.
The release store now supports a server-private per-org canonical payload digest,
bound to organization/release key. In pinned mode it only serves that existing
payload; changed/missing rows fail closed without calling the compute callback.
One actual PostgreSQL regression proves this after CRM changes, payload tampering
and release deletion. The hosting role receives SELECT-only Release privileges;
an explicit separate one-time publisher identity prepares the approved first
release before owner enablement. No new release was published to Production.
Recovery must also disable integration, revoke all grants and rotate artifact/
cookie/signing keys before reopening; pinning does not resurrect revoked grants
or make a stale backup authoritative. Pins are private, never model output.

## Review finding

Periodic recomputation of mutable stocks cannot be approved by checking k=5 in
each report. A change of one in an organization of five exposes a small movement;
nonadjacent reports and combinations can reconstruct intersections even when
pairwise margins look safe. Joint complete-history atoms, complements and net
differences matter. Multiple Task/Case records can also belong to one person:
five records is not a guarantee of five people or formal anonymization/DP.

An additional concrete blocker in the earlier trajectory proposal: v2 persists
aggregates only, not the record membership histories at the original asOf. After
CRM edits/deletions those histories cannot be reconstructed from current records
or invented from aggregate totals. Existing disclosures cannot be reset by
deleting a release, changing policy/key or selecting a new version string.

## First recurring option to review

Prefer one immutable publication of newly CLOSED disjoint creation months,
initially `leads_created` ONLY, rather than refreshing the13-metric inventory.
One org/month publication, fixed Warsaw boundaries, fixed monthly cadence,
private append-only admission ledger and shared payload for all users/vendors.
No per-user releases, rolling/arbitrary ranges, cumulative totals, mutable status,
conversion, source cross-tabs or independent inventory refresh. Counts1..4 stay
suppressed, zero remains zero; a month is never reissued/corrected automatically.
An absent/failed publication must not be presented as zero or current data.

Before enabling even this reduced surface, certify immutable creation-cohort
membership/backfill handling, complete legacy overlap accounting, cross-family/
linked-record risks and the privacy unit. Reject overlapping/reissued months.
If the needed baseline cannot be proved, retain v2 frozen data. Real organizations
have not yet received Production MCP releases, so an approved new contract and
lineage ledger can be installed before the first real disclosure; this is not
permission to erase any previously disclosed organization's history.

The first publisher would run monthly at09:00 Warsaw on day2, in a separate
restricted computation context, reading bounded CRM snapshots and serializing
private ledger admission. API requests never recompute. Persist validated complete
payload/definitions/asOf before serving; unique org/policy/month and a transaction
lock prevent parallel versions. Immutable release rows cannot be pruned to regain
eligibility. Preserve old source asOf on refusal without public per-cell reasons.
No proposed SQL provisioning or cloud schedule is executed in this Draft.

## Mutable-stock option and executable counterexamples

`refreshReview.ts` and six synthetic tests implement OFFLINE admission checks:
disjoint-flow bounds, legacy/key refusal, record-trajectory atoms across ALL
columns, small net differences, deleted-record tombstones, past-membership
rewrites, duplicates and a12-column/100000-record bound. A mathematical pass
ALWAYS returns readyForPublication=false; no runtime route imports these helpers.
They are review tools, not an activated or certified privacy mechanism.

The tests include safe-looking pairwise margins with a three-way atom of one,
5+6 movements yielding a net one, and missing legacy baseline/deleted identities.
Person-level identity, cross-family contribution bounds and a complete released
query matrix remain proof obligations. Extending the horizon needs another review.
Independent noise, rounding or k(delta) alone are not substitutes. A future DP
mechanism additionally requires lifetime privacy-budget accounting and protected
threshold decisions; no epsilon/delta or noise option is approved.

## Practical utility for small organizations

| Artificial workload | Existing/proposed useful output |
|---|---|
|4 leads in a month|Suppressed, never0|
|5 uniform leads|Monthly count5 can be useful; current inventory remains frozen|
|10 leads split4+6 across source/status/conversion atoms|Entire v2 Lead family suppressed|
|20 leads spread over18 source×status×conversion atoms|Most atoms below5; high chance of no useful detailed report|
|5 tasks, one becomes overdue|Stock refresh refused; previous asOf retained|
|10 tasks,5 identical changes|May pass record-level offline checks; still not publication approval|
|Many records belonging to one Client/person|Record k does not establish person privacy|

Thus a small agency should be offered clear asOf/suppression explanations and a
limited closed-month flow pilot, not promised a live AI operations dashboard.
The broader immutable snapshot may be sparse even for an organization with many
records if any historical month/state atom is small. Reducing metric surface can
improve utility without lowering k; adding more dimensions usually makes it worse.

Status: immutable-v2 privacy regressions stay PASS; refresh6/6 offline review tests
PASS. Regular Production publication remains NO-GO until the reduced contract,
privacy unit/legacy/cohort proof, private ledger schema/retention and release are
reviewed and explicitly approved. This does not reopen the accepted vendor trial.

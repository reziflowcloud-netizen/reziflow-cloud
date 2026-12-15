# Analytics refresh proposal — review only, 2026-12-15

Current Production-readiness work supersedes previous pending/hosting/role claims:
[unified readiness and exact release/rollback order](production-readiness-20261215.md).
Earlier sections below retain evidence from their original cycle; no historical
Production audit, accepted vendor trial or Production change was repeated.


Status: design, not activated. PR34 v2 remains one immutable bundle; this proposal
does not block the synthetic MCP trial, lower k=5, disable suppression, add a
release epoch or change an existing release. No Production storage or publisher
is provisioned. Exact stock refresh cannot be made safe merely by adding a clock.

## Proposed first recurring publisher

Use one scheduled **monthly organization publication**, at09:00 Europe/Warsaw on
the second day of each month, with immutable release IDs and explicit source asOf.
Schedule only private computation; failed privacy admission keeps the previous
release and its original asOf. API never recomputes on demand. No per-user releases,
arbitrary ranges, independent metric refresh, rolling-window versions or resets.

Start with Task open/overdue and Case active/ready families under a dedicated
reviewed publication contract. Old cohort state is never described as historical
organization state. Separately publish newly closed, disjoint created-record flow
cohorts once each; do not silently add cumulative totals that include hidden cells.
Legacy v2 values count as previous disclosures. Organizations with v2 cannot opt
into a clean privacy history by deleting their ledger or changing a version string.

## Longitudinal admission, before publishing any updated stock value

1. Retain every previously published column and its exact population definition
   in an append-only private disclosure ledger. Bound initial authorization to12
   candidate monthly epochs; extending that horizon requires another review.
2. The private publisher tracks opaque HMAC record identities and their complete
   membership trajectories across all published columns and the candidate epoch:
   creation bucket (all12 months plus outside), inclusion/absence, active/ready or
   open/overdue states. Stable keys and deleted-record tombstones are required.
   Nothing identifying an individual record is part of MCP output.
3. Partition records by these complete trajectories. Require every nonzero
   observable history atom and relevant complement to contain at least5 records.
   Compare the candidate jointly with **all** earlier releases, not just its
   predecessor. Include sibling metrics and cohort/current totals in the same
   family; independent column admission is forbidden.
4. If any trajectory/complement is1..4, or definitions/identity/contribution
   bounds cannot be proved compatible, publish no new family values. Preserve
   the previous family/asOf without claiming it is current. No detailed public
   reason or per-cell partial response reveals which movement caused refusal.
5. Also refuse a newly exposed raw count/net movement1..4 and review the full
   released query matrix for hidden-atom reconstruction. A pairwise delta test
   alone is insufficient: nonadjacent reports and combinations can reconstruct
   intersections that look safe in each report independently.
6. Serialize publication and privacy-ledger insertion in a private transaction;
   a single admission key per org/epoch prevents parallel callers from obtaining
   different releases. Store the validated complete payload and its definitions
   immutably; serve it identically to all authorized clients.

This is a concrete conservative exact-release candidate for the defined
reconstruction paths, **not** a proof of differential privacy or protection
against arbitrary external knowledge/person-level linkage. Formal privacy review
must validate the complete query matrix, suppression decisions, legacy releases,
cross-family entity links and membership changes before implementation. If that
review cannot certify the release, retain the frozen value; do not replace the
guard with k(delta), cadence, rounding or sticky noise alone.

## Utility and counterexamples

| Artificial organization/change | Proposed outcome |
| --- | --- |
| 4 Tasks total | Suppressed; k=5 unchanged |
| 5 uniform Tasks, 1 becomes overdue | New trajectory atoms1+4; no fresh stock report |
| 10 uniform Tasks, 5 become overdue | Atoms5+5 may pass joint review; publish whole family together |
| 10 Tasks, 1 moves in each of5 successive periods | Each trajectory can remain below5; waiting for a net delta5 alone does not permit release |
| 100 Tasks with many unique state histories | High total does not guarantee usefulness; longitudinal suppression can still prevent updates |
| Monthly new leads5 in a uniform safe category | One immutable closed-cohort flow report may be useful; no hidden-month cumulative total |

For small organizations, useful exact stock updates may be rare. Product should
show source asOf and a plain stale-data message, not fabricate zero/freshness.
The alternatives are accepting that limitation, reducing the metric surface or
seeking separate approval for a formally budgeted approximate mechanism.

## Approximate mechanism: separate research/review gate

A future DP design needs an agreed privacy unit (record vs person/Client), bounded
contributions, finite lifetime privacy budget, composition/accounting across
metrics/epochs, protected threshold decisions and persisted correlated noise.
Naively adding independent noise lets users average repeated releases. Naively
combining DP values with a deterministic raw k=5 eligibility mask can leak through
the mask and is not automatically DP. No epsilon/delta or noise switch is approved
here; exact existing releases cannot be disregarded in that review.

## Acceptance before any activation

Independent review of the above proof obligations and small-organization utility;
synthetic reconstruction tests over adjacent/nonadjacent epochs, intersections,
suppression transitions, deletion/creation, all exposed dimensions and concurrent
publishers; resource bounds for trajectory storage; explicit private-store/key/
retention authorization; clear asOf/error contract; reviewed publisher CI and a
separately approved release. The current synthetic MCP connection uses v2 only.

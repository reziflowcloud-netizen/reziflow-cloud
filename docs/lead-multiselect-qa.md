# Lead multiselect — 2026-12-14

Base: `57549f8b32a09cdcb2c7d66a3a480f9706eb5599`. Draft preparation only; no Production changes.

## Bulk completion follow-up

The initial version missed an interface regression: browser snapshots contained
arrays while the server parser accepted only strings and omitted employeeId in
the filter rehydration. The earlier browser matrix did not exercise this path.
This finding is corrected after integrating released notification main
`1f0582d68b26b79753fcd56450b341fb36361889`.

Server validation accepts legacy strings and current arrays (empty means no
restriction), with at most 100 unique nonempty values, 2000 characters per value
and 8000 per category. Responsible values are canonical positive int32 Employee
IDs. Invalid shapes/duplicates/oversized values reject the whole transaction.
All five predicates are rechecked with employeeId after scoped row/version locks.

Local real PostgreSQL bulk suite: 7/7 PASS, including status and assignment with
five multiselect categories, legacy strings, empty arrays, stale snapshots,
restricted/foreign access, invalid responsible values, and zero partial changes.
Real Chromium HTTP bulk: **53 found → select all → exclude one → confirm 52**,
both status and Employee assignment PASS. Explicit request snapshots contain all
five arrays, preserve the exclusion, and never rediscover later rows. This runs
in the existing mandatory CI browser step alongside the 54-combination matrix.

## Behavior

- Status, source, service/interest, Employee responsibility and temperature accept multiple values. OR within a category, AND across categories; an empty selection imposes no category restriction.
- Desktop and mobile status tiles toggle with an ordinary click and share the same state as dropdown checkboxes. Temperature quick buttons also toggle independently. Each dropdown displays its count and clear action; supports keyboard checkboxes, Escape, and outside dismissal.
- Repeated query keys (`status=one&status=two`, likewise source/interest/responsible/temperature) preserve literal commas and Unicode. Existing single-value links remain valid. `responsible` contains Employee IDs, not User ownership IDs. Existing `staffScope` links/validation remain unchanged and intersect the selection.
- State remains in the list URL, table/board switch, real detail `backTo` link, detail back button and browser history. The existing creation/effective-contact periods remain unchanged.
- Status reasons are the union of reason-enabled selected statuses; a chosen reason is an additional AND predicate and is cleared when no longer valid. An explicit locale-independent no-reason value also handles null/empty historical reasons when multiple statuses are selected. Existing unknown-status fallback is preserved. No status reason is inferred from free text.
- Existing tenant/restricted API predicates remain authoritative. The list API accepts repeated status/source keys. Other list categories, like the existing periods/search, filter the already authorized list in the client. A responsible selection never broadens the fetched access scope, including for historical Employee/User differences or inactive Employees.
- Bulk protocol, fresh access/version checks, immutable captured record list and 1000-record limit are unchanged. All new selections enter the filter key (clearing old selection/resetting page) and snapshot filter metadata; the server still acts only on explicit snapshot records.

## Verification

- TypeScript and database-write-free production build: PASS (unreachable synthetic build URL).
- New selection semantics and URL round-trip tests plus existing list, restricted visibility, routing and assignment tests: **36/36 PASS**, zero skips. Existing bulk request tests cover stale protocol, duplicate IDs and 1001-record refusal.
- Real Chromium against disposable loopback PostgreSQL 18.6 with all 55 repository migrations: **54/54** combinations of widths 769/1024/1440/390/414/430, Light/Dark/Slate and RU/UA/PL; no page overflow, runtime errors or HTTP 5xx.
- Real interactions: checkbox/card synchronization, clearing a selection, two values in all five filters, matching visible rows, table/board, row click → actual detail → actual back button, legacy URL hydration; real API status/source OR and restricted scope, and restricted UI with two responsible values. No foreign-tenant/other-owner records appear.
- Mandatory existing release-checks now includes new model tests and the synthetic browser harness. Existing DB bulk/concurrency/access gates remain in place. No workflow guards removed or weakened.

Reproduce after building/running the app with synthetic `JWT_SECRET` and a disposable loopback schema:

```text
node --test tests/lead-multiselect.test.mjs tests/cases-leads-list.test.mjs tests/lead-responsible-visibility.test.mjs tests/staff-routing-scope.test.mjs tests/manual-lead-assignment.test.mjs
LEAD_FILTER_QA_URL=<disposable loopback notifications_qa or lead_assignment_qa URL>
JWT_SECRET=<same synthetic- prefixed secret used by the local app>
node tests/lead-multiselect-browser.mjs
```

Screenshots and matrix: [desktop](qa/lead-multiselect/desktop-dark-pl.png), [mobile](qa/lead-multiselect/mobile-light-pl.png), [verification](qa/lead-multiselect/verification.json). Full local image matrix is under ignored `.qa/multiselect/`.

Additional baseline: broad local security suite resulted in 63/64 passes across all selected suites. The single failing `integration settings responses expose state and masks` assertion expects `normalizeSettings(nextSettings)`, while released main already returns `normalizeSettings(organization.settings)` after atomic settings merge. Both that test and the settings route are unchanged/blob-identical to main; this static assertion is stale and is not changed in this scoped feature. It is not evidence that credentials are exposed. No claim that the entire historical security suite is green.

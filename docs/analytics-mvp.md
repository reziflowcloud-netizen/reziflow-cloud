# Analytics MVP — internal service, no public endpoint

Base: released notification main `1f0582d68b26b79753fcd56450b341fb36361889`.
Implements decision A from PR #33. No CRM AI chat/UI, provider-key settings,
model calls, OAuth connection or public Analytics/MCP route is added. No module
is wired to Production requests. Only synthetic/disposable databases were used.

`createAnalyticsService(crm, durableReleaseStore, clock)` provides `catalog` and
`query`. Every call checks current same-tenant membership, owner/admin role,
restrictedAccess=false, organization active state and sessionVersion; cached
releases never bypass this. Principal is an internal authenticated context, not
an input field accepted from an AI client. No default/global CRM client or
automatic secret discovery exists.

The strict query schema is exactly `{month:'YYYY-MM', metric:<catalog id or
'summary'>}`. One fully closed Warsaw calendar month from the previous 12 is
allowed. Arbitrary ranges, dimensions, tenant IDs, filters, SQL, entity lookup
and raw-text searches are rejected. DST boundaries are computed with repository
Warsaw helpers. SQL compares UTC instants to native UTC-naive Prisma timestamps
explicitly and independently of the PostgreSQL session timezone.

| Metric | Definition |
| --- | --- |
| leads_created | Eligible Leads created in the month; absent conversion link or a same-tenant Client link. Invalid foreign links are excluded. |
| leads_by_source / leads_by_status | Current state of that cohort at the first release; fixed safe codes only. Unknown/custom labels collapse to `other`; no organization/customer text leaves the service. |
| lead_conversion | Numerator: eligible cohort Leads with a same-tenant converted Client and nonnull convertedAt <= release asOf. Denominator: all eligible Leads created in the month. Includes conversions after month end up to asOf; this is a created-cohort ratio, not conversions performed in the month. |
| clients_created | Clients created in the month. Directly created clients are included; not equated with converted Leads. |
| cases_active | Cases created in the month that remain active under the existing CRM Case status policy at release (archive/refused/closed markers across RU/UA/PL/EN are excluded). SQL and the existing helper share the same marker constants; decisionReceived is not a terminal-state substitute. Parent Client and optional Service must be same-tenant. |
| documents_ready | Ready count, active denominator and ready/active ratio among the same active Case cohort. |
| tasks_open / tasks_overdue | Tasks created in the month with status != done; overdue additionally requires nonnull dueDate < release asOf. |

These are frozen current-state cohort summaries, not reconstructed historical
workflow snapshots. No finance or staff ranking/dimension is implemented.

Privacy policy v1 suppresses an entire family if any nonzero hidden atomic cell
is below 5: Lead source × status × converted, Case active × ready, Task open ×
overdue. Client counts check same-month Lead-origin and other-client groups.
This covers complements as well as exposed groups; requesting a sibling metric
cannot recover the suppressed small complement by subtraction. Empty count is
`zero:0`; a ratio/distribution with no denominator is `unavailable:null`;
privacy refusal is `suppressed:null`. Small exact counts are never returned as
zero. No identifiers, personal data, customer text, documents or messages are
selected for output. Output projection allowlists category keys and numeric
fields; 32 KiB maximum.

All metrics are computed together in a bounded repeatable-read, READ ONLY CRM
transaction (3s per statement, 8s transaction). The release store uses a separate
private database, checks database identity differs from CRM, serializes
per-organization admission (500ms lock timeout) and persists one immutable
monthly payload. It shares 30/user/minute and 120/org/minute quotas across
instances. Overload/timeout fails closed, without raw DB error details. There
is no process-local cache fallback or eviction/recomputation path. Factory
failure rolls back the ledger admission/release transaction.

Ledger DDL exists **only in guarded synthetic tests**; product code provisions
nothing. A future release needs a separately approved private store and roles:
SELECT/INSERT on immutable Release, SELECT/INSERT/UPDATE on Quota, no
UPDATE/DELETE/TRUNCATE of released payloads; a separate controlled retention
process for quota buckets. Do not initialize this using Production credentials.

This is not a formal differential privacy guarantee or a GDPR anonymization
claim. Fixed cohorts, complement suppression and durable releases address the
defined reconstruction paths. Cross-family/cross-month side information and
definition/version changes need further independent privacy review before any
public endpoint or real tenant pilot. A new metric version must not silently
recompute an already released month; version mismatch is unavailable.

Mandatory CI `analytics-mvp.yml` uses two fresh disposable databases and all
repository migrations. Real PostgreSQL tests cover two tenants, forged context,
owner/admin restrictions and downgrade, session revocation, schema rejection,
cross-tenant Client/Case links, values/ratios, safe categories, zero/unavailable/
suppressed, small complements, persisted release reuse across instances, quota,
concurrent release admission, DST and UTC/Warsaw/New York sessions. CRM SQL
instrumentation confirms only reads/transaction configuration during analytics.
Synthetic response example is saved as `.qa/analytics-response.json`; a sanitized
committed copy accompanies this document. No CRM writes or Production setup.

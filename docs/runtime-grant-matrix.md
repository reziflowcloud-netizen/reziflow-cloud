# Runtime grants — fixed candidate profile and source inventory

Source: released main `3bfbb18f0af614d6849667308f046679eb95000e`, all 52 Prisma models.

Final conservative **candidate**, not authorized Production GRANT SQL:
[`runtime-role-profile.json`](../tests/fixtures/runtime-role-profile.json)
explicitly lists49 CRUD tables and3 direct SELECT/INSERT-only history tables.
Every listed table has SELECT; required public sequences have USAGE (nextval/
currval), not UPDATE/setval. No migration metadata, DDL, TRUNCATE, ownership,
admin membership or role elevation. Tests fail when the application-table set
differs from this fixed list. This prevents silently granting future tables.

Actual restricted-login tests now cover main CRM list/create handlers, raw SQL,
sequence-backed inserts/RETURNING, notifications, history and Lead/Case bulk
transactions through1000 records. This profile remains a conservative capability
envelope, not certified least privilege or an exhaustive endpoint certification.
Source-derived reductions below are evidence for future review, **not** the
rights actually granted by the harness. No Production privileges were changed.

**Cutover is blocked:** the actual Client DELETE handler needs StatusHistory
DELETE and can partially delete Payment before failing; Organization DELETE
also calls history DELETE. Direct SI protection is retained. Parent/FK cascades
mean SI is not tamper-proof retention. Maintenance Runner's existing identity
guard also expects the old protected application role. Resolve deletion/
retention/atomicity and Runner compatibility in separately reviewed work before
any switch; do not broaden history privileges to make a smoke test pass.

2026-12-15: independent Draft36 fixes atomicity for Client/Case/Organization,
including safe rollback under this exact unchanged restricted profile. The
Production handler is unchanged until an approved release. Its new private
DocumentCleanupJob outbox is intentionally absent from the52-table fixture;
ACL/RLS/key/worker review is required. Explicit history DELETE remains refused.
See [current report](development-report-20261215.md) and the separate
[Runner compatibility proposal](maintenance-role-compatibility-proposal-20261215.md).

Final role split, Analytics column/read requirements, private ledger/MCP rights,
client inventory and cutover sequence: [security preparation](security-preparation-20261214.md).

This is a reviewable operation inventory, not executable GRANT SQL or a certified
least-privilege profile. Explicit model calls below were extracted from `src`;
raw SQL, indirect/dynamic model access, nested writes, cascades and database
functions require separate manual mapping. Missing calls never imply unused
tables. Mutations with WHERE/RETURNING need SELECT on referenced columns too.

The disposable role tests the fixed conservative capability envelope described
above, not every endpoint against these reduced grants. Production roles/grants/credentials are unchanged.
Do not apply this table automatically or widen grants when an inventory gap is
found. Before cutover, map columns and run real API/bulk/scheduler/auth tests as
the candidate login.

| Table | Explicit model operations observed | DML candidate from those calls (raw/nested review still required) |
| --- | --- | --- |
| User | count, create, delete, deleteMany, findFirst, findMany, findUnique, update | SELECT, INSERT, DELETE, UPDATE |
| PasswordResetToken | create, findUnique, updateMany | SELECT, INSERT, UPDATE |
| PasswordResetRateLimit | deleteMany, upsert | SELECT, DELETE, INSERT, UPDATE |
| Organization | count, create, delete, findMany, findUnique, update, upsert | SELECT, INSERT, DELETE, UPDATE |
| ReferralPartner | create, delete, findFirst, findMany, findUnique, update | SELECT, INSERT, DELETE, UPDATE |
| ReferralAttribution | create, deleteMany, findFirst | SELECT, INSERT, DELETE |
| ReferralCommission | create, deleteMany, findMany, updateMany | SELECT, INSERT, DELETE, UPDATE |
| ReferralPayout | create | SELECT, INSERT |
| LeadStatus | create, createMany, delete, deleteMany, findFirst, findMany, update | SELECT, INSERT, DELETE, UPDATE |
| Lead | count, create, delete, deleteMany, findFirst, findMany, update, updateMany | SELECT, INSERT, DELETE, UPDATE |
| LeadPhone | createMany, deleteMany | SELECT, INSERT, DELETE |
| LeadWebhookLog | create, deleteMany, findFirst, findMany | SELECT, INSERT, DELETE |
| MetaLeadAdsBinding | create, findFirst, findMany, update, updateMany | SELECT, INSERT, UPDATE |
| MetaLeadAdsDelivery | count, createMany, deleteMany, findFirst, findMany, findUnique, groupBy, updateMany | SELECT, INSERT, DELETE, UPDATE |
| LeadContactHistory | create, createMany, deleteMany, findMany | SELECT, INSERT, DELETE |
| LeadMessage | create, createMany, deleteMany, findFirst, findMany, groupBy, update | SELECT, INSERT, DELETE, UPDATE |
| MetaMessageRead | No explicit calls; review raw/dynamic paths | Unresolved; not a no-access conclusion |
| DocumentTemplate | create, delete, deleteMany, findFirst, findMany | SELECT, INSERT, DELETE |
| UiSectionSetting | deleteMany, findMany, upsert | SELECT, DELETE, INSERT, UPDATE |
| CustomSection | create, delete, deleteMany, findFirst, findMany, update | SELECT, INSERT, DELETE, UPDATE |
| CustomField | create, delete, deleteMany, findFirst, findMany, update | SELECT, INSERT, DELETE, UPDATE |
| CustomFieldValue | createMany, deleteMany, findMany, upsert | SELECT, INSERT, DELETE, UPDATE |
| Client | count, create, delete, deleteMany, findFirst, findMany, update | SELECT, INSERT, DELETE, UPDATE |
| ClientPhone | createMany, deleteMany | SELECT, INSERT, DELETE |
| ClientFamilyLink | createMany, deleteMany, findMany | SELECT, INSERT, DELETE |
| Case | count, create, delete, deleteMany, findFirst, findMany, findUnique, update, updateMany | SELECT, INSERT, DELETE, UPDATE |
| Payment | aggregate, create, delete, deleteMany, findFirst, findMany, update | SELECT, INSERT, DELETE, UPDATE |
| Document | create, deleteMany, update | SELECT, INSERT, DELETE, UPDATE |
| Comment | create, deleteMany, findFirst, updateMany | SELECT, INSERT, DELETE, UPDATE |
| CommentAuthor | No explicit calls; review raw/dynamic paths | Unresolved; not a no-access conclusion |
| CommentRevision | create | SELECT, INSERT |
| StatusHistory | create, createMany, deleteMany | SELECT, INSERT, DELETE |
| Task | create, createMany, delete, deleteMany, findFirst, findMany, update | SELECT, INSERT, DELETE, UPDATE |
| CaseStatus | create, createMany, delete, deleteMany, findFirst, findMany, update | SELECT, INSERT, DELETE, UPDATE |
| TaskPriority | create, createMany, delete, deleteMany, findFirst, findMany, update | SELECT, INSERT, DELETE, UPDATE |
| Service | create, createMany, delete, deleteMany, findFirst, findMany, update | SELECT, INSERT, DELETE, UPDATE |
| CaseOption | create, createMany, delete, deleteMany, findFirst, findMany, update | SELECT, INSERT, DELETE, UPDATE |
| ServiceDocumentRequirement | create, findMany, update | SELECT, INSERT, UPDATE |
| CaseChecklistItem | count, create, findFirst, findMany, update, updateMany | SELECT, INSERT, UPDATE |
| Employee | create, delete, deleteMany, findFirst, findMany, update, updateMany | SELECT, INSERT, DELETE, UPDATE |
| LeadChannelRoute | create, deleteMany, findMany, findUnique, update | SELECT, INSERT, DELETE, UPDATE |
| LeadChannelRouteMember | count | SELECT |
| CaseCustomDate | create, delete, deleteMany, findFirst | SELECT, INSERT, DELETE |
| DocUpdate | create, delete, deleteMany, findFirst, findMany, update | SELECT, INSERT, DELETE, UPDATE |
| CaseDocument | create, delete, deleteMany, findFirst, findMany, update | SELECT, INSERT, DELETE, UPDATE |
| TravelHistory | create, delete, deleteMany, findUnique | SELECT, INSERT, DELETE |
| PreviousPolandStay | createMany, deleteMany | SELECT, INSERT, DELETE |
| Notification | count, create, createMany, findFirst, findMany, findUnique, updateMany | SELECT, INSERT, UPDATE |
| NotificationPreference | findUnique, upsert | SELECT, INSERT, UPDATE |
| PushSubscription | count, create, deleteMany, findFirst, findMany, findUnique, updateMany | SELECT, INSERT, DELETE, UPDATE |
| NotificationPushDelivery | create, createMany, findFirst, findMany, updateMany | SELECT, INSERT, UPDATE |
| ConferenceEvent | create, findMany | SELECT, INSERT |

Shared capabilities: CONNECT to the intended DB, USAGE on approved schemas and
necessary sequences only; no ownership, migration metadata, schema creation,
TRUNCATE, admin membership, SET ROLE elevation, CREATEDB/CREATEROLE/BYPASSRLS or
replication. Append-only history tables should not inherit UPDATE/DELETE. Review
PUBLIC, TEMP, default ACL and managed-schema behavior independently.

For the internal Analytics service, CRM inputs are SELECT-only: Organization
status, User identity/role/restrictedAccess/sessionVersion, Lead created/source/
status/conversion fields, Client createdAt/tenant/id, Case created/status/ready/
clientId/serviceId and Service tenant/id, Task created/status/dueDate. No
User.password, client identity fields, financial tables or messages are needed.
The separate private ledger has its own SELECT/INSERT Release and SELECT/INSERT/
UPDATE Quota capability; it must not share the broad CRM runtime login.

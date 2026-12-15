# Runtime grants — reviewed fixed envelope, not Production SQL

Current union has53 models:49 explicit CRUD tables,3 direct SELECT/INSERT-only
history tables, and DocumentCleanupJob reserved from generic grants. The actual
fixture is [runtime-role-profile.json](../tests/fixtures/runtime-role-profile.json).
Existing required sequences get USAGE, never UPDATE/setval. No migration metadata,
DDL/TRUNCATE/owner/admin membership. New/unknown tables fail matrix review.

Restricted-login CRM/list/create/task/notifications/raw SQL/nextval/bulk and
atomic deletion now PASS; Client DELETE no longer needs StatusHistory DELETE.
Existing FK history cascade on parent deletion is preserved; SI is not indefinite
history retention. No grants were widened to make tests pass. Explicit separate
outbox profile: web INSERT only with organization/initial-state RLS; worker SELECT
and eight lifecycle-column UPDATE only, no CRM/INSERT/DELETE/TRUNCATE. FORCE RLS
and revocation of PUBLIC/managed default privileges are in the draft migration.
The reviewed worker uses exact current/session identity, no memberships/admin flags.

| Role | Reviewed authority |
|---|---|
| CRM runtime |49 CRUD +3 SI; separately authorized outbox INSERT only |
| Cleanup worker |Outbox SELECT and lifecycle-column UPDATE only; no CRM |
| Analytics reader |Required columns on7 CRM tables only; no secret/financial/contact columns, writes or sequences |
| Private MCP runtime |Private OAuth lifecycle/quotas/consent/revocation/audit; immutable release SELECT only |
| Publisher |Private release SELECT/INSERT and publication quotas only; no grants, CRM writes or web credential |
| Migration/operator |Existing explicit protected owner identity; separate approval, never app fallback |

Actual candidate capabilities/default/PUBLIC ACL and installed Runner configuration
still require separate Production authorization and staging verification. Draft33
now prepares closed outbox SQL/RLS restore proof and sealed role-capability drift;
no installed guard is changed. Future new-sequence split-role migrations still
STOP. See [unified release plan](production-readiness-20261215.md).

The older source-derived inventory below is historical/review context, not a list
of grants to apply. Parent cascades and raw SQL require explicit review.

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

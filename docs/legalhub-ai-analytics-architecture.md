# LegalHub AI Analytics — decision A

2026-12-15: [current cycle](development-report-20261215.md) adds one bounded
synthetic HTTPS tunnel and real password-form proof. Actual vendor discovery
passed; final vendor consent/tool calls remain pending. Production remains
unchanged. [Recurring refresh proposal](analytics-refresh-proposal-20261215.md)
is review-only and does not replace the immutable v2 release contract or k=5.

Status: accepted decision A, 2026-12-14. [Draft PR #34](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/34) implements Analytics v2 on released multiselect main. Nine creation-cohort and four explicitly named frozen current-inventory metrics share one immutable organization bundle, with joint month/outside-window suppression and unchanged k=5. [Dependent Draft PR #35](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/35) implements disabled synthetic MCP Streamable HTTP, OAuth/PKCE, consent, live org/user grants, revocation and minimal connection administration. Real HTTP/SDK tests use only artificial data and private disposable storage. No public Production MCP endpoint, actual hosted ChatGPT/Claude connection, customer-data transfer or Production provisioning occurred. Directory work remains future reviewed scope. User decision excludes any future embedded CRM AI chat/analyst UI or provider-key settings.

## Product boundary

Organizations connect LegalHub to **their own ChatGPT and Claude accounts**. One LegalHub Analytics API supplies a remote MCP service used by both clients. LegalHub does not call OpenAI or Anthropic model APIs.

No embedded CRM AI chat, provider API-key settings, model picker, prompt editor or proprietary AI analyst interface is planned. CRM may eventually expose ordinary connection administration: enable integration, inspect grants, disconnect and review access history. This is access administration, not an AI conversation surface.

```mermaid
flowchart LR
  C[Organization's ChatGPT account] -->|OAuth / MCP| M[LegalHub remote MCP]
  A[Organization's Claude account] -->|OAuth / MCP| M
  M --> P[Shared authorization and Analytics service v2]
  P --> Q[Fixed server metrics / bounded read queries]
  Q --> D[(Tenant-scoped CRM data)]
  P --> S[Aggregate privacy and output validation]
  S --> M
```

The MCP adapter validates tool schemas/OAuth grants and maps calls to the shared analytics service. Business definitions, access checks, privacy filtering and query budgets live in that service. The unified Analytics API currently is an internal service contract, not another public HTTP surface. Public hosting requires a reviewed adaptation and separate release authorization. [Implemented MCP and first synthetic vendor connection plan](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/codex/mcp-20261214/docs/legalhub-mcp.md).

The catalogue below is historical planning, not a claim that every proposed metric exists. The implemented13-metric catalogue and privacy v2 are defined by PR34; Lead contacts, finance, staff ranking and arbitrary dimensions remain backlog. Inventory is frozen at release asOf and is never labeled an organization snapshot of the requested month. Small-organization usefulness is limited by whole-family suppression; no privacy threshold was lowered.

## Repository evidence and metric catalogue

Reviewed base: `57549f8b32a09cdcb2c7d66a3a480f9706eb5599`, `prisma/schema.prisma`, `src/app/dashboard/page.tsx`, `src/lib/apiScope.ts`, `leadAssignmentPolicy.ts`, `staffScope.ts`, `leadListFilters.ts` and `authToken.ts`.

| Data | Available inputs | Safe proposed v1 calculation / limitation |
| --- | --- | --- |
| Lead | organizationId, createdAt, status, source, urgency, convertedClientId, convertedAt | New-lead counts, current status/source/temperature distribution; created-cohort conversion ratio = converted by asOf / eligible cohort. Return numerator, denominator and definition. Zero denominator gives null. |
| Lead contacts | lastContactAt, LeadMessage timestamps, nextContactAt | Due/overdue contact counts and current missing-next-contact count. Effective contact follows the existing latest-contact rule, with tenant-scoped message timestamps only. No message bodies. |
| Lead interests | serviceInterest is free text, not Service FK | No raw text dimensions in v1. A future reviewed mapping can produce approved service categories; never infer or disclose raw values. |
| Client | organizationId, assignedToId, createdAt | New-client counts within permitted scope. Do not equate this with Lead conversion: clients may be created directly. |
| Case / Service | organizationId, clientId, employeeId, assignedToId, serviceId, status, decisionReceived, dates, documentsReady | Current case/status/service counts and document readiness. Validate tenant on related Client/Service. Current workload is not a historical snapshot. |
| Task | organizationId, assignedToId, status, dueDate | Current outstanding/overdue counts. No reliable completedAt field: do not claim historical time-to-completion. |
| Payment / Case amounts | Payment.caseId, amount, date; Case.totalValue, totalPaid, contractValue | Later candidate only. Payment has no organizationId or currency field; inherit tenant/access through Case, never sum different amount definitions or assume currency. Float values need a reviewed money/reconciliation policy before exposure. Not v1 revenue/profit. |
| Employee / User | Employee.userId, organizationId, active; User role/restrictedAccess/sessionVersion | Authorization and local scope only. No staff names, identifiers, per-person performance rankings or employee-level groups in v1. |

Lead has no complete immutable status timeline: do not promise historic stage conversion, stage dwell time, response SLA, attribution ROI, CAC or profit. Case StatusHistory must be assessed separately before any historical series. Null tenant rows and invalid cross-tenant relationships are excluded/fail closed and counted only in private operational quality telemetry.

## Analytics API contract (proposed)

Versioned routes, all authenticated and read-only with respect to CRM records:

- `GET /api/analytics/v1/catalog`: static approved metric definitions, units, supported time buckets and privacy policy version; no tenant labels or record lookup.
- `POST /api/analytics/v1/query`: fixed JSON query schema, despite POST it cannot mutate CRM data. Accept only metric enum, an approved calendar period and optional approved dimension enum; no unknown fields, SQL, entity IDs, search, expressions, joins, tenant IDs or user-supplied predicates.
- `POST /mcp`: illustrative remote Streamable HTTP JSON-RPC endpoint, with optional GET streaming/session cleanup according to the negotiated MCP specification. MCP sessions never confer authorization independently of the bearer token.

Proposed MCP tools: `analytics_catalog` and `analytics_summary`. Each has a clear title/description, JSON input/output schema, `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`. Annotations describe behavior; server checks enforce it. No CRUD, freeform SQL, document retrieval, exports, search, arbitrary resources or URL-fetch tool.

Synthetic request:

```json
{"metric":"leads_created","period":"previous_calendar_month","dimension":"source_category"}
```

Synthetic response (shape only, not real CRM data):

```json
{
  "schemaVersion":"1",
  "metricVersion":"1",
  "metric":"leads_created",
  "timezone":"Europe/Warsaw",
  "period":{"from":"2026-11-01T00:00:00+01:00","toExclusive":"2026-12-01T00:00:00+01:00"},
  "asOf":"2026-12-14T12:00:00Z",
  "unit":"count",
  "privacy":{"policyVersion":"1","minimumCohort":5,"suppressed":false},
  "groups":[{"category":"manual","value":25},{"category":"website","value":30}]
}
```

Server fixes timezone and inclusive-start/exclusive-end date boundaries; handles Warsaw DST explicitly. Reject unsupported periods/dimensions rather than improvise. Return definition, asOf and data-quality/availability indicators; distinguish zero, unavailable and suppressed values. No row samples, record IDs, tenant IDs, SQL/debug details or database errors in responses. Use the same asOf within a bounded read transaction for a multi-metric response. No unbounded pagination of customer data.

## Tenant isolation and authorization

1. Owner/admin explicitly enables this integration for one organization; default OFF. This does not connect every user or grant access to either provider automatically.
2. User initiates connection from their ChatGPT/Claude account and signs in to LegalHub. Consent identifies provider client, the single organization, read-only aggregate scope and revocation path. Separate grants for every organization/client/user combination; switching CRM organization does not retarget an existing grant.
3. Use a reviewed OAuth 2.1 authorization-code flow with PKCE S256, state, exact registered redirect URIs, short-lived one-use codes, resource/audience binding, issuer/client/scope/expiry validation and protected-resource/authorization-server metadata. Support the provider's currently documented client registration/discovery method; do not copy callback URLs from this plan into an allowlist without checking current vendor documentation.
4. Existing CRM JWT cookies are for interactive sign-in/consent only. Do not hand cookies or CRM signing keys to either provider. MCP gets dedicated audience-bound bearer tokens. Hash refresh tokens/grant secrets at rest, rotate refresh tokens, detect reuse; never log tokens or accept them in query strings.
5. On every call resolve a trusted principal from token/grant storage, then check live user membership, role, restrictedAccess, sessionVersion, organization enablement and grant revocation. Never trust model arguments or MCP session tenant metadata. Restrict v1 analytics to current unrestricted owner/admin; restricted or downgraded users are denied. A future employee-scoped version must intersect existing access predicates and cannot be enabled by selecting an Employee filter.
6. Every base query includes trusted organizationId. Related joins check both relationship ID and organizationId; Payment/child entities inherit validated parent scope. assignedToId (User access) and employeeId (business responsibility) stay distinct. Never use a guessed Employee/User mapping.
7. Cache keys include organization, user/permission version, grant/client, metric version, normalized period, privacy policy and asOf. No shared cross-tenant cache. Authorization happens before cache lookup. Organization disable, disconnect, membership/role change and token reuse immediately revoke grants and invalidate cache; refresh denial alone is insufficient while an access token is valid.

Proposed future storage: `AnalyticsConnection` per organization/client, `AnalyticsGrant` per user/client/organization and permission version, rotating token hashes, bounded audit events. Schema/roles/migrations are intentionally not created now. Consent and token writes are security administration, not AI tools that mutate CRM records.

## Privacy and execution controls

- Allowlist aggregate DTO fields at the output boundary; no raw ORM objects. Exclude names, emails, phones, PESEL, passports, notes, messages, tasks' description/clientName, attachments, freeform reasons and custom field values. User-entered status/source/service names can contain PII or instructions: return only curated category codes in v1, with no arbitrary custom labels.
- Initial cohort threshold proposal: k=5, with complementary suppression for totals/subgroups. Fixed calendar buckets and a small set of non-composable queries; disable arbitrary intersections/employee dimensions. A low count is suppressed, not reported as zero. Small organizations may get no releasable result.
- Suppression alone does not establish anonymization. Security/privacy review must test differencing across periods, dimensions, repeated requests and users before release. Budget equivalent queries at organization level as well as grant/user level; deny combinations that permit reconstruction. Do not promise absolute anonymity from aggregates.
- Model output stays untrusted. Returned data is data, never tool instructions. No customer text or URLs that could carry prompt injection. Do not let a model generate additional filters or execute an inferred query.
- Starting budgets for load testing: 30 calls/minute per grant, 120/minute per organization, two concurrent calls per organization, 366-day maximum supported horizon, 24 buckets, 20 categories, 32 KiB response, 3-second SQL statement limit, 8-second total request deadline. Return 429/Retry-After or controlled unavailable; never bypass authorization/privacy under retry/load. Adjust only from synthetic load evidence.
- Parameterized server-owned queries only. Read-only transaction and restricted DB capability; no generic SQL executor, model-provided column/order/table names, security-definer escape hatch or network calls inside DB transactions. Optional aggregate snapshot schema for later scale, with no production provisioning now.
- Log only internal correlation, tool/metric enums, duration, coarse outcome, privacy/budget decisions and internal grant references. No prompts, tool result payloads, record IDs or provider tokens. Proposed retention: 30 days for minimal access audit, subject to approved retention policy and restricted staff access.

## GDPR and vendor boundary

Before a real tenant pilot, document controller/processor responsibilities for LegalHub, each organization and the selected ChatGPT/Claude product; verify the actual account/workspace terms, DPA, subprocessors, retention, training controls, deletion and international transfer mechanism. A personal subscription and a business workspace may have different contractual controls; do not assume the former satisfies an organization's obligations.

Complete data inventory, lawful-basis/necessity review, privacy notice/consent wording and DPIA screening with the responsible privacy/legal owner; complete a DPIA if required by that assessment. Confirm whether even aggregate output can remain personal data. No production data may enter provider testing, diagnostics, directory submission examples or support tickets during this phase. Disconnect stops future access; it does not automatically erase conversations already held by an external provider. Explain the provider-specific deletion process before connecting.

Legal review reference: [EU GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/), especially Article 28 (processor contract), Article 35 (high-risk processing assessment) and Chapter V (international transfers). Applicability must be assessed for the selected product and actual processing, not assumed from the MCP protocol.

## Synthetic validation and directory roadmap

1. Implement only against disposable synthetic databases: two tenants, overlapping category codes, unassigned/inactive/cross-tenant historical links, small cohorts, DST boundaries, empty/zero denominators and inconsistent financial totals. No Production clone or backup.
2. Mandatory tests of the real Analytics service and MCP transport: forged tenant inputs, same ID in another tenant, wrong issuer/audience/client, revoked/expired/replayed tokens, role downgrade, organization disable, permissions/cache isolation, cursor/period limits, SQL/prompt injection, request budgets and suppression/differencing. Prove no CRM writes. Test concurrency and denied calls using actual PostgreSQL.
3. Separate synthetic custom-connector trials in ChatGPT and Claude, with their real consent/revocation flows. Do not confuse a local protocol test with provider compatibility. Subscription/workspace administrator availability must be verified for the target accounts at pilot time.
4. Prepare public stable HTTPS MCP URL, verified domain/developer identity, privacy/terms/support URLs, tool definitions and schemas, synthetic reviewer account/data, setup guide, accessibility/security tests, uptime and incident ownership. OpenAI and Anthropic have independent review/publication processes; one approval does not imply the other. No listing is submitted now.
5. After independent security/privacy review and explicit release authorization: private tenant opt-in pilot, measure bounded load, then directory submissions. Publication is a future milestone, never guaranteed by protocol compatibility. No CRM AI interface or provider API-key implementation is a dependency of any milestone.

Official references verified 2026-12-14 (recheck before implementation/submission):

- [OpenAI MCP authentication](https://developers.openai.com/plugins/build/auth): OAuth 2.1, resource metadata, audience and client discovery contract.
- [OpenAI directory submission](https://developers.openai.com/plugins/deploy/submission): verified identity, remote MCP package/auth configuration, automated checks, review and publication. The former Apps SDK submission URL currently redirects here.
- [Anthropic connector submission](https://claude.com/docs/connectors/building/submission): HTTPS remote server, OAuth for user-account tools, tool annotations, client testing and listing materials.

Open decisions before implementation: approved metric dictionary/category mapping, privacy release policy, target account contractual eligibility, OAuth authorization-server implementation and hosting, capacity/SLO evidence. These do not block filters or notification fixes.

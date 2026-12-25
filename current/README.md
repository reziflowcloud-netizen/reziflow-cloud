# Current CRM questions — isolated candidate #96

Serving mode is enabled only by a signed TestRezidents.current.v1 configuration.
The existing OAuth issuer offers a separate crm.current:read choice for each
new approval. Old grants can read the static guide and existing aggregates.
CRM /bridge?manage=1 disconnects one provider. CurrentJournalV1 events use
private Artifact storage with a 30-day expiry and never contain inputs or results.
The authority verifies signed requests on /current with an independent restricted
database connection. Selection cursors are encrypted for cross-instance paging.

The remainder describes the isolated test harness. No principal, SQL, arbitrary field name, custom URL or query
fragment is accepted from a model. The current public #91 service only serves
the synthetic immutable report. Its scope and k=5 policy stay unchanged.

## Flow

1. An organization authorizes a named personal administrator for
   `current-records-v1` in a separate private database. The test operator
   enrolls a fixture explicitly. Neither an unconfigured organization nor
   aggregate-v1 approval qualifies. The CRM validates active membership,
   admin role, restricted flag, session version and demo exclusion.
2. A separate local issuer uses the existing OAuth implementation, PKCE,
   CSRF, registered redirects and a new `crm.current:read` consent. The
   synthetic session signing key is disposable. Each user approves each
   client. Existing grants are never imported. Turning the organization
   off revokes connections. No long-lived production credentials are used.
3. The MCP worker gets only its dedicated private runtime database URL.
   PostgreSQL denies that role CONNECT to the CRM fixture. A local IPC
   request goes to a CRM-side service which rechecks permissions, performs
   one read-only repeatable snapshot and returns only structured totals,
   groups or one page. No full CRM dataset enters model context.
4. The CRM service keeps opaque handles for three minutes, bound to the
   connection, actor, organization and session version. Each page re-runs
   the original selection, reauthorizes nested relations, and rejects
   changed results, foreign handles, expired handles or revoked access.
   Restart loses handles safely. Pages contain at most 10 records.
   Limit the question if a source scan exceeds 500 rows, 5000 payments,
   100 groups or the existing 32 KiB tool response limit. The result is
   refused rather than silently truncated.

## Asking questions

ChatGPT or Claude selects tool arguments from the descriptions and strict
schemas. In the isolated test the SDK supplies these arguments directly.
Natural language interpretation quality has **not** been measured. No AI
model is called by CRM. Ask for clarification when dates or people are
ambiguous. Answer in the question language with asOf, applied filters, Warsaw
period and currency. No matches, missing dates and zero balances are distinct.

| Question | Tool arguments | Fixture answer |
|---|---|---|
| У кого больше всего задолженности? | crm_query domain=cases groupBy=employee balance=debt | Second employee key, 700 PLN. First, 400 PLN. |
| Покажи эти дела | crm_records selection from query, optional group from groups[i].key | Two cases across both groups or one for the leader. Follow next until null. |
| Звідки прийшли ліди, які стали клієнтами? | crm_query domain=leads converted=true groupBy=source lang=ua | One each from Facebook Lead Ads, Instagram Lead Ads and unclassified Meta Lead Ads. |
| Ile wpłynęło w listopadzie 2026? | crm_query domain=cases date=payment month=2026-11 lang=pl | Four payments, 700 PLN received. No profit calculation. |

## Coverage and exclusions

| Area | Available | Boundary |
|---|---|---|
| Cases and stages | Active/closed, status stages from CRM #62, service, employee, unassigned, linked User fallback, created and business dates | Current state of selected cases only. Custom labels are safe IDs. No stage timeline. |
| Finance | Signed contracts, contract values, cost, paid, sum of per-case positive debt, overpayment, debtor cases, payments by date, mismatch count | PLN in integer grosz. Compare all-time payments against totalPaid separately. No profit, tax, invoice text or bank data. |
| Leads and clients | Source, status, employee, conversions, distinct linked-client case counts | No contact details, names or client dossiers. |
| Tasks, staff and calendar | Open, overdue, due dates, missing dates, workload by employee, selected case deadlines | No task bodies, HR data or unrelated calendar entries. |
| Documents | Presence and readiness on authorized cases | No file content, names, storage URLs, checklist text or OCR. |
| Custom fields, correspondence, notes | Excluded | Require separate rights and individually reviewed types. No free text. |
| Settings, credentials, notifications, billing, partner and marketing sections | Excluded | No account access data, secrets, writes, campaigns, payments or exports. |

Run `node current/run.mjs` after a locked install and Prisma generation with
PostgreSQL binaries on PATH, no configured database environment and Node 24.
The disposable cluster is bound to loopback. Only synthetic tenants are seeded.
For production a separate reviewed service identity, CRM read role, consent
management surface, authenticated service transport, long-lived refresh and
vendor trials are outstanding. Do not copy this harness or fixture trust into
a deployment. Rollback of this candidate requires no change to #91.

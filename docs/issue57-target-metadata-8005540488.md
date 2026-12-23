# Issue57 — bounded technical target/configuration result

Authority: [coordinator8005540488](https://github.com/reziflowcloud-netizen/reziflow-cloud/issues/57#issuecomment-8005540488), preparation only. Technical metadata is observed, not a serving-health or release approval. Private target identifiers, physical binding, operator names, connection inputs and raw catalog results remain in protected local custody, outside GitHub.

## Target and permitted channel

The authenticated Supabase dashboard identified the LegalHub organization as Pro, the main CRM project as Nano in eu-west-1, and the distinct MCP private project as Micro. The main project reference matched the exact Direct hostname declared by the existing active local operator profile before authentication. The dashboard account classification was Owner; this does not establish a PostgreSQL session or application identity. No Kitchen database was accessed. The connected Supabase tool inventory exposed only Kitchen, so no SQL, project-detail or log call was made through that mismatched connection. The correct existing dashboard session and fixed local operator profile supplied the permitted target proof instead.

One bounded libpq session used only the existing Direct operator credential for normal authentication, the existing approved CA and the same exact endpoint. No environment decryption/import/export, application connection/process access or new provider credential was used. DNS/TCP checks preceded credential use. TLS was `verify-full`; the transaction was explicitly read-only with catalog-only search path, 3-second statement/connect timeouts, 500-ms lock timeout, 4-second idle-in-transaction timeout and a 12-second child-process bound. The child had a closed environment and no credential arguments. No business rows, activity snapshot, query text, raw logs or maintenance/advisory locks were requested.

The preliminary helper refused locally on the existing approved legacy three-principal ACL layout, before credentials or SQL. Source review then separated validation of those fixed approved profile/env/CA inputs from the stricter new output directory. No old ACL was changed. The single successful technical session followed that source review. It is not a retry of the historical R2 operation; R2 remains terminal UNKNOWN.

## Observed database baseline

| Metadata | Observed result |
| --- | --- |
| Correct target / private physical binding | PASS; retained locally; not exported |
| Server | PostgreSQL17.6; dashboard service17.6.1.141; no upgrade |
| Own libpq backend TLS | TLS1.3, 256 bits; CA and hostname verified |
| Session classification | Existing operator only; inherently unfiltered under FORCE RLS |
| Current#62 application actor/input | UNKNOWN; neither substituted nor inferred |
| Public tables / RLS-enabled / FORCE-RLS | 53 /32 /0 |
| Public policies / routines / SECURITY DEFINER routines | 7 /1 /0 |
| Outbox / analytics-private schemas | Absent /0 |
| Ledger | 55 rows, zero unfinished entries |
| Operator public CREATE / public tables with some write privilege | true /53; operator scope only |
| Nonowner table-default ACL entries for this operator / named new LegalHub logins | 8 /0 |
| Old local profile / CA / libpq executable | Before/after hashes unchanged |
| Business rows / Production writes | 0 /0 |

The observed operator's existing flags satisfy the *inherent visibility* condition if that exact operator is later explicitly selected as migration creator. This does not select or attach a credential, approve a future creator, or prove effective grants/policies for the restricted identities. Counts are not the closed structure/default-ACL proof required by the Runner. The eight default-ACL entries need the future exact creator/recipient/capability check; no grant was added or widened.

## Offline ledger comparison, without another connection

The captured metadata was compared with Git#62's 55 migration blobs. A first generic check found51 exact byte hashes, three newline variants and one non-generic match. The latter is the already reviewed historical mixed-EOL `20261011180000_document_checklist_v2`, explicitly pinned by exact#71's existing migration-provenance guard. This was not accepted by inventing a new exception.

The existing exact#71 `Get-MigrationFiles` and `Compare-MigrationLedger` functions then ran **offline only** against the captured ledger: PASS,55 applied /0 failed, with only `20261215000100_document_cleanup_outbox` pending in the56-file candidate. All checks used the existing safe-EOL/provenance rules unchanged. No ledger/source repair, new SQL connection, lifecycle command, Preflight or Apply occurred. This is ledger provenance, not full schema-drift or backup/restore proof.

## Deployment/configuration metadata

Read-only Vercel metadata matched the repository, exact released#62 `672f3cb2301c27ab1a4963cf912dd6378a14a4a0`, READY status and CRM alias. Runtime health was not probed. Returned alias inventory was partial:20 records with further pagination and five project domains; no all-ingress claim follows.

SSO protection is enabled with `all_except_custom_domains`; password and trusted-IP protections are disabled. Those settings do not supply a universal downtime gate. Project defaults report Fluid Compute,300-second timeout and `iad1`; selected deployment metadata declares `dub1`, matching source. Actual per-function bounds/backend location remain unverified. A project `live` field was not interpreted as application availability.

Only nondecrypted environment metadata was inspected. Production notification/event flags were plain true; QStash/cron and database settings were sensitive entries whose values/captured application input remain UNKNOWN. No secret-valued getter, environment decryption, app process probe, request log or deployment/build-log read occurred. Existing provider READY/alias metadata is not an immutable retained rollback artifact or captured-input recovery record.

## Remaining boundaries

Current#62 actor/input, exact closed schema/policy/default-ACL before-image, full ingress/producer inventory and actual quiescence, real backup/restore/capacity, immutable Vercel candidate/fallback/input custody and future creator/profile selection remain unproved. No fresh activity snapshot was authorized or collected. Direct libpq TLS PASS does not resolve historical Pooler backendTLS=false, E1/SSL Enforcement or unknown historical origins. No Prisma/Pooler test or historical audit was repeated.

No R1/R2 retry, live Preflight/Apply, business-record read, migration, grant/role/policy change, SSL toggle, downtime, environment change, deployment/merge, storage/worker execution, paid provisioning, Stripe or MCP activation occurred.

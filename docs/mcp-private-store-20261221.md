# MCP private store and recovery - December21

## Actual private project

Owner created ONE `legalhub-mcp-private`, private identifiers retained in the protected record, in the verified LegalHub Pro organization (Dashboard: `reziflowcloud-netizen's`). Micro/1GB, eu-west-1, PostgreSQL17.12. Existing CRM `[CRM project identifier retained in protected record]` and Kitchen untouched. Authorized cost remains about $10 additional / $35 total monthly Supabase before tax/overages. No second project, PITR, IPv4 purchase or additional Vercel project.

Data API OFF and new-private SSL Enforcement ON were verified again AFTER physical restore. Pool size15/client maximum200 unchanged. No real records, organizations, releases or connections loaded. MCP remains OFF; neither private service role can log in. CRM Enforcement unchanged.

## Identity-bound bootstrap and privileges

`scripts/security/mcp-private-bootstrap-locked.sql` requires the approved physical cluster+database hash, empty public/private schemas and absent custom role names. Wrong identity and repeated bootstrap refuse atomically. The reusable renderer preserves PostgreSQL dollar-quoted bodies without string-replacement expansion.

Actual bootstrap and post-restore bootstrap PASS: eight private tables, all eight ENABLE+FORCE RLS, eleven policies, two NOLOGIN/NOINHERIT roles without admin flags or memberships. `legalhub_mcp_runtime` and `legalhub_analytics_publisher` retain the reviewed narrow grants. Runtime has no database CREATE/TEMP or CREATE in ANY schema. PUBLIC temporary-table rights explicitly revoked in this private database only. Managed/public access and creator defaults checked independently. No active credentials/membership granted. Application guard and actual local negatives reject TEMP/public CREATE privilege drift; no grant widening.

Physical binding: `6253674572a05ecdd395d63245656049521a09fbe8e4b29fbd1f064d76d7f0b1` = SHA256(cluster system identifier + ':' + database OID), not a host label. [Sanitized actual evidence](evidence/mcp-private-store-20261221.json).

## Protected keys and owner profile

Fresh RSA3072/RS256, cookie and 32-byte artifact AEAD keys sealed outside Git with CurrentUser DPAPI, closed current-user/SYSTEM ACL, CreateNew and purpose binding. Actual repeat recovery/signature/wrong-purpose verification PASS. No keys or owner URLs installed in Vercel or exposed to the web process.

Owner manually entered the EXISTING new-project DB password through the local helper. Protected profile existence, ACL, decryption and fixed project scope now PASS. Password never appears in chat, arguments or output. The cloud probe receives it on child stdin with a filtered environment, checks fixed private identity and only reads metadata/empty private tables. No CRM owner profile/fallback.

Local key and logical-backup recovery depends on THIS Windows profile and host. It is not recovery from machine/profile loss. Off-machine custodian/vault recovery and separately authorized server-only Sensitive installation remain pilot gates.

## Actual TLS/Pooler proof

Prisma5.22 actual cold/warm reconnects PASS through shared Session5432 and Transaction6543 with explicit approved CA, strict hostname/chain validation, one-connection limit and bounded read-only transactions. BOTH return expected physical binding and `pg_stat_ssl` for their own PostgreSQL backend TRUE. Transaction mode needs `pgbouncer=true` for prepared-statement compatibility. No endpoint/trust fallback or CRM reads/writes; no Production client changes.

Separate pre-authentication PostgreSQL SSLRequest probes PASS on both shared endpoints: TLS1.3, unrelated CA and hostname mismatch rejected for expected certificate reasons, not network timeouts. These Node probes are not Prisma negatives; existing synthetic actual-engine CI covers those. New-private Direct returned ENOTFOUND before authentication during restore; no authenticated new-private Direct claim. No IPv4 add-on. Existing accepted CRM Direct evidence is separate; deployed CRM client inventory remains a gate.

## Backup/restore: exact scope

1. First actual Supabase daily physical snapshot `2026-12-21 09:33:27 +0000` restored into THIS new private project. Dashboard reported restoration complete, project Healthy. Binding unchanged; public/private tables and custom roles absent as expected: snapshot PRECEDED bootstrap. Locked bootstrap then reapplied and eight RLS tables/eleven policies/two NOLOGIN roles reverified. PASS for empty-baseline provider recovery, not nonempty grants or later schema recovery.
2. Actual strict-CA `pg_dump` of BOTH live private schemas restored locally into a fresh disposable database with exact reviewed schema/roles. Eight tables, columns/types/defaults/nullability, other constraints and RLS policies match; all eight row counts zero. PG18 additionally catalogs NOT NULL constraints; nullability is compared through EVERY column's `attnotnull` across PG17/18. Actual cloud probe PASS `2026-12-21T10:07:41.302Z`: cloud writes0, CRM rows read0. Native dump sealed with DPAPI, recovery byte comparison PASS, plaintext dump removed. Raw tool errors, tokens, secrets and request bodies not logged.
3. Separate actual local nonempty synthetic pg_dump/restore PASS preserves two canonical disclosure pins and audit. Before runtime: organizations OFF, all grants revoked, artifacts purged. Immutable releases, revoke-only connections, FORCE RLS and DDL-drift refusal hold. Included in exact-head MCP CI. No repeat of accepted actual vendor trial or historical audit.

Included Pro daily backups retain seven days. Initial physical snapshot does NOT include later private schema; today's encrypted logical copy covers it. Before real-data pilot verify post-bootstrap recovery point, external pin custody and off-machine key recovery. On restore keep integration OFF, revoke ALL connections, purge artifacts, rotate credentials/signing/cookie/AEAD keys and verify immutable pins before fresh consent. Custom-role passwords are not backed up by provider. No second Micro/paid PITR or working CRM recovery.

Sources: [Supabase backups](https://supabase.com/docs/guides/platform/backups), [Prisma and Transaction Pooler](https://supabase.com/docs/guides/database/prisma), [compute](https://supabase.com/docs/guides/platform/compute-and-disk).

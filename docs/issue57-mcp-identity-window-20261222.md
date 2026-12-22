# Issue57 - authorized narrow MCP identity window; partial preparation executed

Owner has now explicitly authorized this concrete narrow preparation boundary. Existing
owner approval for staged Analytics/MCP releases to one synthetic pilot remains
valid. It does not erase the earlier separate restriction on Production role/grant
changes. No additional approval for the same staged release is requested here.

## Exact reviewed sources

The applied SQL profiles were reviewed at #54 exact70ccd44ee38632b0151d5e38ca778385f8ddf3bb
and remain byte-identical in corrected reference68fd63e2ee09aa7b09a1eeb6257f35b902631846:

- scripts/security/mcp-crm-reader.sql
- scripts/security/crm-analytics-reader-rls-profile.sql
- scripts/security/mcp-private-store.sql (already installed in the separate private store)

[SHA256/profile receipt](evidence/issue57-mcp-profile-review-20261222.json).
Existing candidate CI validates actual restricted-role behavior. Do not copy the
whole integrated stack into Production or replace it with an owner connection.

## Reviewed operation boundary

After confirmed off-machine key/pin recovery, independently verified pilot
identity and recoverable provider backups:

1. In CRM create ONLY legalhub_analytics_reader: NOINHERIT, NOSUPERUSER,
   NOCREATEDB, NOCREATEROLE, NOREPLICATION, NOBYPASSRLS, no memberships/ownership.
   Grant the exact reviewed column SELECT envelope on seven tables/31 columns,
   plus schema USAGE/connection needed for this identity. Install exactly the
   seven reviewed reader SELECT policies; current_user predicate is role bound.
   No password/email/name/contact/financial/message/document columns, writes,
   sequences, migration metadata, admin memberships, history or outbox changes.
2. In the NEW private store only, provision protected login credentials for the
   two already prepared runtime/publisher roles. Preserve installed narrow grants,
   all eight FORCE-RLS tables and eleven policies. Runtime cannot change releases,
   revoke audit history, create database/schema/temp objects or become an owner.
   Publisher credential is never a web-runtime credential.
3. Store credentials outside Git with strict ACL, use the existing approved CA
   and strict hostname/chain validation. Check actual independent LOGIN roles,
   current_user=session_user, narrow effective rights/defaults/membership and
   physical separation with bounded metadata only; missing/excess rights STOP.
   Do not grant more to make a check pass. No owner fallback or SET ROLE proof.
4. Integration remains OFF. Prepare only the approved synthetic organization's
   reviewed immutable release, independent pin/manifest, consent and callback
   record. k=5, joint suppression, no refresh. Server-only Sensitive installation
   and deployments occur only in the already authorized staged release once ALL
   applicable privacy/recovery/ingress gates pass. No broad enablement.

Do NOT change the working CRM application role, PostgreSQL owner, Maintenance
Runner installation/profile, history policy, outbox, other grants, SSL Enforcement,
endpoints, database versions, schemas/migrations, compute or paid services.

## Existing release authorization, conditional on completed gates

Analytics #55 first; record READY deployment and #56-compatible rollback/smoke.
Then extract/reduce MCP against that ACTUAL released main, preserve shared-demo
binding/session safeguards, Dublin placement/exclusions and corrected dependency
pin; rerun exact diff and CI. Deploy MCP OFF, then the one privately approved
pilot and personal unrestricted admin, both actual providers, independent
results/asOf/receipt/isolation/revocation. Never infer the pilot from the first
admin or reconnect without valid consent. No publication or other organizations.

## Actual reconciled execution

Owner authorized this narrow identity/grant preparation. Encrypted cloud export,
actual downloaded-copy comparison, source-free fresh protected restore and owner
custody confirmations PASS before execution. Independently resolved pilot/admin/
excluded shared-login bindings are protected; no first-admin inference.

- Private transaction committed: only the two prepared service roles enabled
  LOGIN with their previously archived independent credentials. Eight empty
  FORCE-RLS tables/eleven policies, grants, ownership/membership and connection
  limits preserved. Real libpq LOGIN checks PASS. Actual Prisma5.22 runtime
  Session5432/Transaction6543 and publisher Session5432 checks PASS, strict client
  and backend TLS, current_user=session_user, narrow rights. The publisher
  cross-mode probe refused P2037 under the unchanged one-connection limit;
  supported publisher use remains one manually controlled Session connection.
- First CRM transaction refused SQLSTATE42809 in a sequence privilege guard;
  rollback verified reader0/policies0. Do not retry the whole identity window or
  reapply private passwords. Protected attempt markers and results retained.
- Corrected CASE guard prevents calling the sequence-only function on other
  relation kinds regardless of plan order. Reference68fd regression tests both
  scan configurations and refuses explicitly granted sequence USAGE; all five
  exact-head workflows PASS.
- Separately reconciled CRM-only transaction committed: reader NOLOGIN,
  NOINHERIT/no admin flags/memberships, 31 SELECT columns on seven tables and seven
  exact reviewed reader policies. No writes or sequence privileges. Reader
  password is NOT installed. No claim that CRM PUBLIC database TEMP was revoked.
- Actual standard CRM Transaction6543 and Session5432 have strict client TLS but
  backend TLS false. Retain reader NOLOGIN and MCP OFF until the separate TLS gate
  is resolved. No unapproved Direct/alternate-host fallback.

Existing CRM application identity/grants, history, outbox, installed Maintenance
Runner, Vercel environment, deployment, migrations and SSL Enforcement unchanged.
This is an authorized Production database metadata change, not a claim that all
Production state was untouched. No real records loaded into the private store.

See [current capability receipt](evidence/issue57-mcp-readiness-20261222.json) and
[TLS gate](issue57-tls-gate-20261222.md). No new paid service; no passwords/keys in
chat or public evidence. Future disclosure pins/release/manifest custody is still
pending; the current archive cannot cover records that do not yet exist.

# C1 actual Next application rehearsal adapter — NEVER MERGE

Base is released#56 e1d5406fa388dfe35dba02bdfa94ad2962baa7b9. This branch is
test-only and MUST NOT be merged/promoted to Production. Existing account/project
and no incremental paid services only. No hosted result is claimed by this file.

## Explicit test-only differences

- The existing login handler calls a private observer with its actual imported
  app Prisma singleton immediately before the normal login query. Original
  credential, tenant, CSRF, session and#56 demo checks remain in place.
- The observer validates strict require/strict/sslcert/pgbouncer options, a fresh
  synthetic-role prefix and a privately pinned target digest. It validates exact
  approved CA bytes at /var/task/certs/supabase-prod-ca-2021.pem. Three successful
  own READ ONLY metadata checks are cold, warm and disconnect/reconnect; later
  calls do not repeat metadata. A refusal permanently stops that process's
  observer. Responses never contain diagnostics. Fixed safe log receipts contain
  only version/base/opaque process instance/phase/CA path and hash/boolean results.
- No administrative flag may be true; current/session role must equal the new
  synthetic app role. This is not a full membership/ownership review; synthetic
  setup separately must grant only scoped app DML, no object ownership/admin role.
- Prisma engine error logging is disabled. Login catches observer failure through
  its existing safe error-name path. No URL/role/identity/request/raw error log.
- Universal middleware first checks Preview-only synthetic configuration, exact
  released base, at most60-minute server window and a43-character random private
  header token against a SHA256 digest. Missing/expired/wrong config returns404.
  Platform Deployment Protection remains enabled in addition to this gate.
- Only login/logout, fixed read-only app endpoints/pages and Next static assets
  are reachable. Provider/webhook/internal jobs, file writes, MCP, billing,
  registration/reset and arbitrary write methods are blocked. The base middleware
  and normal route auth apply after this guard; auth/static paths retain their
  original middleware bypass only AFTER the private guard. No diagnostic route.
- Branch-specific auto-deployment is disabled; Dublin retained. No project or
  Production setting is changed by this source.
- The ordinary framework browser job is skipped ONLY for this exact test branch:
  its loopback fixture cannot satisfy the deliberately strict private Preview
  gate. This skip is not a regression PASS. Dedicated CI runs refusal tests,
  exact-source equivalence, TypeScript, actual Next build, artifact exclusion and
  actual login-function CA/observer trace checks. Webhook regressions retain
  their unchanged synthetic workflow and are not bypassed.
- The inherited Meta workflow's single Lead multiselect browser matrix step is
  also skipped ONLY for this exact private test branch. All other steps and
  jobs are preserved. Its ordinary local fixture cannot satisfy this adapter's
  private Preview guard; the skip is NOT a multiselect/browser PASS and does
  not weaken that guard. The complete reviewed source delta list now contains
  twelve files, including these two narrowly scoped workflow exceptions.

Package/lock, schema, Next configuration and public CA bytes must equal base.
Canonical Git/Linux CA file SHA256 is
700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7;
Windows CRLF checkout SHA256 is1dcaafbf6fda7f21e34ff35825c1a1354408ea11e5839157e690af851c73453a.
The certificate DER fingerprint is identical. Linux runtime pins canonical LF
bytes; offline Windows receipts distinguish canonical Git equality from checkout
byte equality. No synthetic CA substitution is proposed.
Offline source-equivalence receipt refuses any unreviewed path delta. Root must
record exact committed source/build/trace receipt and compare deployed revision;
existing PR59 trace evidence alone is not this rehearsal's hosted evidence.

## Execution and evidence contract

Do not install Production/owner/maintenance/private-MCP credentials. A fresh
isolated synthetic database and fresh least-privilege app role are prerequisites.
Only synthetic app credentials enter Preview. Mask inherited provider/account
secrets with inert branch-only settings. DIRECT_URL must be an unreachable dummy;
all outbound integrations remain OFF. Target digest input is exactly
hostname:port/database|decodedUsername, computed privately from the new approved
test target. It is not a physical database binding or proof of Production input.

Use actual password login and known tenantA/B fixtures. Collect three sequential
login receipts on the SAME opaque process instance: cold, warm, reconnect. A
different instance is not warm/reconnect proof; do not relabel it. Confirm normal
authorized list data and cross-tenant refusal. Confirm unauthenticated platform
and private gate refusal and expiry. No provider side effects or real data.

After the bounded session revoke deployment access, delete only the rehearsal
Preview, remove only its newly created branch-specific settings and retire only
its new synthetic credentials/database access; verify endpoint unavailable and
prior Production metadata unchanged. Source retention does not leave an endpoint
active. No Production rollback or automatic Enforcement change.

Even an eventual rehearsal PASS is candidate evidence for this exact synthetic
Next artifact. It is NOT actual Production credential/options/CA attestation,
full Runner preflight or an SSL cutover decision. C1 approval remains separate;
do not silently install the sealed administrative local actor.

## Server-only configuration schema

All values are new synthetic/Preview-only inputs, never Production values:

| Key | Required constraint |
| --- | --- |
| VERCEL_ENV | preview, provider-supplied |
| C1_REHEARSAL_SYNTHETIC | true |
| C1_REHEARSAL_BASE | exact released base above |
| C1_REHEARSAL_NOT_BEFORE / C1_REHEARSAL_EXPIRES_AT | ISO UTC window, positive and at most60minutes |
| C1_REHEARSAL_TOKEN_SHA256 | lowercase SHA256 of fresh random32-byte base64url token; raw43-character token only in origin-scoped x-c1-rehearsal header |
| C1_REHEARSAL_ROLE | fresh legalhub_c1_ plus12–32 lowercase alphanumeric characters; no administrative flags/ownership |
| C1_REHEARSAL_TARGET_SHA256 | lowercase SHA256 of privately verified fresh synthetic target tuple described above |
| DATABASE_URL | new synthetic role, existing approved-style eu-west-1 Transaction6543 route, /postgres, require/strict/sslcert exact path/pgbouncer=true; no sslrootcert/duplicate/unknown parameters |
| JWT_SECRET | fresh synthetic session secret; not shared with any running app |
| DIRECT_URL | unreachable dummy, never used for build migration or runtime fallback |

Other inherited provider settings must be neutralized branch-only. No NEXT_PUBLIC
secret, credentials in argv, raw request-body or environment export. Representative
bulk/notification regressions are REUSED accepted-source/CI evidence, not claimed
as new hosted execution; this rehearsal allows only login and scoped reads.

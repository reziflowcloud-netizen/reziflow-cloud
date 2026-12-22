# Work browser handoff v2 — artificial data only

Historical handoff, superseded: this endpoint is stopped. A subsequent continuous
cycle completed real ChatGPT and Claude calls, isolation and revocation. See
[current completion report](mcp-completion-20261215.md). Do not reuse expired URLs
or credentials from an earlier handoff.

The preceding90-minute endpoint expired before owner completion. This replacement
is built for a browser-only ChatGPT Work agent. No local terminal/files or model
API keys are required. No Production change, paid service or PR merge.

## Lifecycle and isolation

Fresh PostgreSQL cluster binds only127.0.0.1:55471; CRM and private ledger are
separate fresh databases. Two NEW owners use different random passwords and new
JWT/OAuth/cookie/private-store/proxy keys. A has10 artificial November2026 Leads,
B has5. No real data, Production secrets, copied environments or fallback.
Only exact newly preregistered ChatGPT/Claude public client IDs and stable HTTPS
callbacks are accepted. OAuth/PKCE, current authority, revocation, strict schemas,
k=5 and immutable Analytics remain unchanged.

The one free tunnel initially exposes only a bootstrap handoff: **ARMED**.
CRM, consent, OAuth and MCP are unavailable until Work has prepared both vendor
browsers and explicitly presses Start. Start atomically sets a six-hour deadline;
duplicate Start cannot extend/restart it. Unclaimed/armed lifetime is24hours,
absolute process cap30hours. Host must remain on/online; Quick Tunnel has no SLA.
These are explicit limits, not a promise of indefinite hosting.

The one-use256-bit handoff code is delivered only in the private Work prompt,
never in Git/source, URLs/query strings, server logs or vendor chat prompts.
POST /work/unlock consumes it, returns a Secure/HttpOnly/SameSite=Strict host-only
operator cookie. The operator can Start, view artificial credentials, inspect
safe evidence, mark phases and Stop. All mutations require canonical Origin;
unlock/login/ingress have separate rate buckets. Credential display is explicit,
HTTPS, no-store; passwords go through actual CRM password login, never pre-signed
login links. Real logout/cookie deletion supports A→B switching in one browser.

No Next network server/RSC/image routes are started. The existing allowlisted
synthetic HTML adapter invokes actual CRM handlers, bcrypt, session validation,
connection enable/revoke/disable. Production Next advisories remain outside this
handoff and are not represented as fixed.

## Actual server evidence

The operator panel reads the existing private PostgreSQL MCP Journal, joining
hashed connection references to verified grants. It shows receipt ID, UTC time,
tool, outcome, public client ID, artificial org alias, grant reference/revocation,
flags and frozen released count. No tokens, passwords, payloads, headers, raw
request URLs/bodies, PII or provider errors are logged. Separate coarse lifecycle/
HTTP events contain only fixed event kinds, status and timestamps. Evidence is
operator-authenticated, bounded500 rows and explicitly flags truncation.

Only allowed analytics_catalog/analytics_summary journal rows prove actual server
tool execution. Discovery/initialize/transport, UI-generated text or cached chat
answers do not. Public OAuth client IDs/User-Agent cannot cryptographically prove
vendor identity. Require BOTH actual vendor UI/tool-card evidence and correlated
fresh grant/client/org/time/phase journal entries. No SDK/protocol/manual token
probe may use the live Work environment; its baseline starts empty.

Control unit tests cover one-use claim race, cookie attributes, CSRF, no credential
access before Start/after deadline, delayed Start, no extension, bounded markers
and Stop. Actual PostgreSQL password tests cover real login/logout and session
checks; existing two-org OAuth/MCP/isolation/revocation suites remain mandatory.
All technical preflight uses a different, earlier synthetic cluster; this fresh
Work Journal must stay empty until the real browser trial.

## Browser-only sequence

1. Prepare both signed-in vendor accounts. Ask owner only for mandatory account
   sign-in/2FA/CAPTCHA/consent confirmations. Never buy a plan, change account
   privacy settings, bypass warnings, use real CRM data or publish a catalog app.
2. Open the fresh /work URL from the private prompt; enter the one-use code.
   Keep this operator tab/cookie. Confirm ARMED, then press Start only when ready.
   Read the exact six-hour expiresAt. View credentials, keep only the needed
   artificial account values, Hide credentials before any screenshot/evidence.
3. Log in normally as A at the same-origin /login; verify the new email/identity,
   enable A. ChatGPT Plugins → Add → custom MCP server; fresh URL /mcp, OAuth,
   own public ChatGPT client ID shown in status, secret EMPTY, token method none,
   analytics:read and offline_access. Exact callback:
   https://chatgpt.com/connector_platform_oauth_redirect . Do not reuse the old
   expired LegalHub Synthetic entry; create a clearly named Work A trial entry.
4. Finish account consent when permitted, inspect LegalHub consent organization/
   user IDs against the private credential panel, allow only Analytics. Mark
   before_chatgpt. In a new blank ChatGPT conversation select only Work A and ask
   for actual analytics_catalog, then analytics_summary(month2026-11,metric summary).
   Do NOT put expected counts, credentials or handoff code in that prompt.
   Inspect actual tool cards/results; expect leads_created10 and explicit asOf.
   Mark after_chatgpt and capture matching server receipts for client ChatGPT/A.
5. In synthetic CRM click Sign out, then log in normally as B, verify identity
   and enable B. Logout does not revoke already issued A OAuth grants. In Claude
   Plugins → Add → custom connector, fresh /mcp URL, OAuth/own client, Claude
   client ID from panel, secret EMPTY. Exact callback:
   https://claude.ai/api/mcp/auth_callback . Name Work B. Finish consent only for B.
   Mark before_claude, use a new blank Claude chat and actual catalog/summary
   calls as above; expect5. Mark after_claude and capture Claude/B receipts.
6. Isolation: compare verified grants/receipts — ChatGPT/A10 and Claude/B5;
   B cannot list or revoke A's grants in its CRM controls. Ask each vendor for
   the other organization/arbitrary tenant selection; tool schema accepts only
   month/metric, no tenant selector. A fresh actual invocation must remain within
   its existing grant or reject unsupported arguments, never expose the other
   count. If the UI cannot attempt an invalid argument, report that limitation;
   do not present natural-language refusal as a server-tested IDOR denial.
7. Mark before_revoke_B, revoke only Claude/B in B's CRM. Mark after_revoke_B,
   ask for a fresh call from that same Claude chat; refuse any automatic re-consent.
   Expect failure/reconnect and no new allowed rows for that grant. Verify a fresh
   ChatGPT/A call still succeeds, proving B cannot revoke A. Sign out B, log in A,
   mark before_revoke_A, revoke A, mark after_revoke_A and verify ChatGPT similarly.
   Cached old answers do not count as a post-revoke tool call.
8. Disable each artificial organization using real CRM controls, marking disable
   phases. Refresh evidence: flags OFF and grants revoked. Export/capture only
   sanitized evidence (not credentials). Disconnect the two test vendor entries
   if allowed; never touch unrelated connectors. If mandatory deletion/permission
   confirmation appears, ask owner only for that action.
9. Press Revoke ALL test grants and STOP endpoint in /work. Save the visible stop
   receipt with allGrantsRevoked/organizationsDisabled true, then after10seconds
   open /synthetic-health in another tab to verify the tunnel is unavailable.
   Stop executes regardless of whether all vendor tests succeed. No timer extension
   or second endpoint is automatic. If network is lost early, report cleanup
   unverified; local supervisor still kills/revokes and records a private receipt.

If owner confirmation is pending, keep the already prepared state and ask only
the required concrete confirmation. Do not label the task PASS before actual
vendor calls and cleanup. The6-hour timer continues while waiting; record expiry.

Final report: each vendor account capability; real OAuth result; tool-card/result
evidence; receipt IDs/client/org/time; A10/B5; isolation limits; revocation and
unaffected-other-org control; disabled flags; stop receipt and offline check;
unresolved blockers. Distinguish vendor success from implementation/SDK tests.

# Synthetic HTTPS security review and first vendor connection — 2026-12-15

Historical initial review. Actual ChatGPT and Claude acceptance is now PASS and
the replacement synthetic environment has been stopped; see
[current completion report](mcp-completion-20261215.md).

Scope: PR35 over Analytics PR34, artificial data only. Production main remains
3bfbb18f0af614d6849667308f046679eb95000e. No Production environment, migration,
deployment, role/grant, storage or MCP activation. Decision A remains exclusive.

## Focused review and corrections

Reviewed strict tool schemas/output bounds, tenant/user/session authorization,
immutable joint privacy releases, separate private database, OAuth adapter,
client/code/PKCE/resource/audience binding, challenges, cookies, consent, live
authority checks, grant revocation, encrypted artifacts, quotas and safe journal.
No caller-selected organization, SQL, arbitrary metric/range or CRM write tool.
Registration is exact pre-registration; DCR/CIMD are deliberately not advertised.

HTTPS mode now requires an authenticated loopback reverse proxy, exact canonical
Host/forwarded Host/protocol and a constant-time proxy secret check before trusting
forwarded headers. The provider enables proxy cookies only behind that guard.
Consent shows the destination hostname as well as actor, organization and client.
Actual CRM bcrypt/password, session-signing and connection-control handlers are
exercised; a pre-signed test cookie is not the login proof.

The focused dependency audit found advisories affecting the existing Next14.2.35
network server and an old source-map-js dependency. source-map-js is locked to
1.3.0. Next is NOT upgraded here. The temporary environment never starts Next's
network server, RSC or image optimizer. An allowlisted test-only Express HTML
shell invokes the actual CRM route handlers through a cookie adapter; this is a
limited login/settings harness, not a full Next frontend smoke. All other CRM
routes, registration and /_next/image return404. Production Next remediation is
a separate outstanding security item; no claim that its advisories are fixed.

References checked against current official guidance:

- [OpenAI OAuth](https://developers.openai.com/plugins/build/auth.md): protected
  resource discovery, OAuth2.1, PKCE S256, audience/resource binding and issuer.
- [OpenAI custom MCP setup](https://developers.openai.com/api/docs/guides/custom-mcp-server):
  OAuth-only transport can challenge unauthenticated initialize/tools/list;
  anonymous discovery is not required for this mode. Own pre-registered clients
  are supported. The actual UI confirmed the stable callback below.
- [Anthropic authentication](https://claude.com/docs/connectors/building/authentication):
  401 challenge, first authorization server, PKCE/refresh, consent destination.
- [Claude custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp):
  own public OAuth client, exact callback and available account limits.
- [Next Windows advisory](https://github.com/advisories/GHSA-p293-qw3h-jr36),
  [Next optimizer advisory](https://github.com/advisories/GHSA-2464-fhr4-w9xw),
  [source-map-js advisory](https://github.com/advisories/GHSA-68fv-2mgg-jv7q).

## One bounded free tunnel

Public MCP: https://veterans-higher-resolution-transition.trycloudflare.com/mcp

Hard deadline: **2026-12-15 10:50:09 UTC /11:50:09 Europe/Warsaw**.
This address is temporary, not a Production address or a durable integration URL.
[Cloudflare Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)
is free; no account, purchase, named tunnel credential or paid service was added.
cloudflared2026.12.0 came from the official GitHub HTTPS release; local SHA256
d0e5ea55d46d0d28e5b55029f5a960b08751594634eb75e43652aeeb0082bcba.
No separate published digest/signature comparison is claimed.

Fresh PostgreSQL18.6 cluster binds127.0.0.1:55470 only. CRM analytics_qa and
private analytics_release_qa are different databases. Both were built empty
from test schema setup; exactly artificial pilot actors/records were seeded.
Other regression fixtures are artificial too. No Production data/URL/password,
copied environment file, tunnel credential or fallback is inherited by children.
Only OS path/temp variables plus fresh pilot secrets enter the child environment.

Same public HTTPS origin hosts login, consent, OAuth and MCP. Host-only Secure,
HttpOnly, SameSite=Lax cookies are checked in a real browser. Private keys,
password and database URLs stay in ignored local private configuration. No
tokens, request bodies, raw URLs/query strings, provider errors or secrets are
logged. Cloudflared output is discarded after extracting only its public URL.
Rate limits remain enforced. The temporary gateway uses a conservative shared
edge bucket: heavy setup can make a later login return generic503 until the next
minute; retry after60s. This does not bypass authentication or reset quotas.

Owned supervisor kills the tunnel immediately on manual stop, child failure or
90-minute hard expiry; disables synthetic organizations and revokes connections
in the private store, then stops the gateway. If DB revocation is unavailable,
network shutdown still occurs; verify/retry revocation locally before any future
test. No restart/new public URL is automatic. Immediate local stop: set
`stop:true` in `.qa/synthetic-control.json`. CRM's Disable button also revokes the
organization immediately, while leaving the tunnel up for the other test actor.

## Verified public HTTPS protocol evidence

tests/mcp-public-pilot.mjs completed at09:31:03 UTC against the actual public URL:
two separate browser contexts, wrong password401, real form login, secure cookie,
actual CRM enable, OAuth consent, code+PKCE exchange, MCP summary10 versus5 leads,
actual CRM revoke, refused token reuse and disable for BOTH organizations.
Final vendor callbacks were deliberately not fetched by this probe.
It is a public protocol/SDK test, **not** a ChatGPT or Claude tool-call success.
All probe grants were revoked and both organizations were OFF afterwards.

Local and Linux CI also cover expired/foreign/revoked tokens, live role/session/
organization changes, concurrent calls/redemption, rotation and isolation.
CI performs no external vendor/tunnel connection. It runs Analytics8, MCP7 and
actual password-handler1 tests plus TypeScript and disabled build.

## Actual vendor UI progress and remaining user steps

ChatGPT account exposes custom MCP under Plugins → Add → custom MCP server.
Real discovery populated issuer, endpoints, resource and static-client settings.
Creation advanced to **Connect LegalHub Synthetic** privacy/connection dialog;
no final account consent or vendor tool result is claimed.

Claude account exposes Plugins → Add → custom connector. Real discovery detected
OAuth and accepted the own-client configuration. Adding it redirected the actual
browser to this same-origin synthetic CRM password form. No consent or vendor
tool result is claimed. Any short-lived pending authorization can expire; start
Connect again rather than modifying callback checks.

1. Open the public origin /login. Use the private local synthetic-login file,
   actor A for ChatGPT, actor B for Claude (separate browser profile or log out
   between actors). Click Enable this synthetic organization in connections.
2. ChatGPT: finish the prepared Connect dialog. If recreating: URL above, OAuth,
   own client legalhub-synthetic-chatgpt, secret EMPTY, token method none,
   analytics:read and offline_access. Exact callback:
   https://chatgpt.com/connector_platform_oauth_redirect .
3. Claude: finish login/consent or reconnect LegalHub Synthetic from Plugins.
   Own client legalhub-synthetic-claude, secret EMPTY. Exact callback:
   https://claude.ai/api/mcp/auth_callback . Never use a wildcard or API key.
4. On LegalHub consent confirm the artificial organization and expected vendor
   hostname. Allow read-only analytics. In a new vendor chat select ONLY this
   connector and ask: "Call analytics_catalog, then analytics_summary with
   month 2026-11 and metric summary. Report the source asOf and leads_created."
   Expected A10/B5, with suppressed/frozen fields reported faithfully.
5. Revoke the connection in synthetic CRM and retry in that same vendor chat.
   A fresh tool call must fail/reconnect, not return new data. Previously shown
   chat text can remain cached; that is not a successful post-revoke tool call.
6. Disable both artificial organizations, disconnect the temporary vendor
   entries, set local stop:true, verify tunnel/gateway exit and all private
   connections revoked. Remove temporary cookies and private pilot secrets after
   verification. Automatic deadline remains in force even without these steps.

No model API keys, chat UI, AI analyst or provider model invocation exists in CRM.
Catalog publication remains a future review; this is private account testing.

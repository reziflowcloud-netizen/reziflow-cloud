# Real ChatGPT and Claude MCP completion — 2026-12-15

## Result and scope

Actual signed-in ChatGPT and Claude browser connections PASS. Both vendors ran
`analytics_catalog` and `analytics_summary` against the same temporary HTTPS
issuer, using distinct public OAuth clients and artificial CRM owners. No SDK
probe used the live vendor-trial databases. Real CRM password login, consent,
concurrent independent connections, organization isolation and revocation PASS.
The endpoint, gateway and owned synthetic PostgreSQL cluster are now stopped.

Architecture remains exclusively own ChatGPT/Claude → LegalHub MCP → Analytics.
No AI chat, analyst UI, provider API-key settings or model calls from CRM.
Production main remains `3bfbb18f0af614d6849667308f046679eb95000e`. No merge,
Production deployment, migrations, PREFLIGHT/APPLY, environment, role/grant,
SSL Enforcement, Maintenance Runner or paid-service changes. PR30/backlog preserved.

## Browser defects fixed without weakening authorization

1. Native consent form submission under `Referrer-Policy: no-referrer` emitted
   `Origin: null`; the strict Origin check correctly returned Forbidden. Consent
   and OAuth HTML now use `same-origin`, which still withholds cross-origin
   referrers. Exact Origin, interaction-bound single-use CSRF, live CRM session,
   role and tenant checks remain mandatory. Null/cross-origin requests still403.
2. Chromium applies `form-action` to redirects. Consent allows only self and the
   provider-validated preregistered callback origin. The provider's account-switch
   auto-form uses its own SHA256 script hash, without unsafe-inline; its logout
   routes now reside under the allowlisted `/oauth/` prefix. Callback URI matching
   remains exact in oidc-provider. No wildcard callbacks or arbitrary scripts.
3. Standard MCP clients requested `offline_access` without OIDC `prompt=consent`.
   oidc-provider therefore omitted the durable offline grant; changing CRM owners
   invalidated the earlier browser-bound grant. The authorize adapter now requires
   provider consent when offline_access was explicitly requested and no prompt or
   signed request was supplied. It adds no scope and never overrides prompt=none
   or signed request objects. The actual consent states the requested read-only
   background access, one-hour bound, five-minute access tokens and revocation.
   Refresh issuance additionally requires offline_access in both source and grant.
   Default provider session-expiry checks remain; no blanket session bypass.

References checked against current official requirements on2026-12-15:
[OpenAI OAuth](https://developers.openai.com/plugins/build/auth),
[Anthropic OAuth](https://claude.com/docs/connectors/building/authentication),
[MCP authorization2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization),
[browser Origin behavior](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Origin).
Protected-resource/auth-server discovery, authentication challenges, exact
registered callbacks, public-client authorization code, S256 PKCE, resource/
audience binding, token rotation, live permissions and revocation stay enforced.
Preregistered clients work for both vendors; DCR/CIMD remain disabled. Official
directory publication is future work, not claimed by this synthetic trial.

## Actual vendor evidence

Run `15242bee`, active2026-12-15T12:54:01.469Z, original hard deadline18:54:01.469Z.
One free Cloudflare tunnel remained available through diagnosis; gateway reloads
preserved issuer, signing keys, active grants and deadline. There was no deadline
extension, production fallback or inherited Production credentials.

| Actual browser | Bound organization | Catalog Journal receipt / UTC | Summary receipt / UTC | November2026 leads | Returned immutable asOf |
|---|---|---|---|---:|---|
| ChatGPT | A |15 /13:17:02.740|16 /13:17:05.290|10|2026-12-15T13:03:13.663Z|
| Claude | B |18 /13:18:39.286|20 /13:18:43.420|5|2026-12-15T13:11:31.218Z|

The asOf values deliberately remain the first release times, not tool execution
times. No refresh or new privacy mechanism was activated; k=5/suppression remain.
The providers were asked for a fresh call without supplying expected counts.
Browser tool cards/results were correlated with private PostgreSQL allowed tool
rows, distinct fresh client/grant references, timestamps and control markers.
These are real vendor calls, not successful discovery, model prose alone or an
SDK test represented as a vendor trial. A public client ID alone is not proof
of vendor identity; the browser/server correlation is the evidence.

[Sanitized server evidence and cleanup receipt](evidence/mcp-vendor-15242bee.json)
contains fixed fields only. Raw tokens, passwords, signing keys, cookies,
authorization URLs, request bodies and unrelated account data are excluded.
Protected local source receipts remain outside git under `.qa/work-pilot-v3/`.

## Isolation and revocation

- Actual A and B logins used different artificial owners; B CRM settings exposed
  only B's connections, and the MCP schemas offer no caller-selected tenant.
  A returned10 while B returned5 through distinct server-bound grants.
- B's grants were revoked in real CRM while B remained enabled. Marker
  `after_revoke_B`13:21:00.277Z precedes Claude's new tool attempt: UI required
  authentication, MCP ingress401, Journal denied transport receipt21 at
  13:21:15.090Z. No later allowed B tool row.
- After B revocation, actual ChatGPT A still returned10 without reauthorization:
  summary receipt22 at13:21:17.747Z. This also exercised continued access beyond
  the initial five-minute access-token lifetime following the B account switch.
- A's grants were then revoked while A remained enabled. Marker
  `after_revoke_A`13:22:32.886Z precedes ChatGPT's fresh requested call, which failed
  during refresh with invalid_grant/reauthentication required. Safe ingress records
  OAuth POST400 at13:22:43.266Z; no post-revocation allowed A tool row. Unlike B,
  this failure happened before MCP dispatch, so no denied MCP row is claimed.
- Both organization flags were subsequently disabled through actual CRM controls;
  all six grants from this diagnostic session were already revoked. Automated
  PostgreSQL negative tests additionally cover forged tenant input, expired/foreign
  tokens, changed role/session/org status, refresh replay, simultaneous calls,
  code redemption races and revocation before exchange. Natural-language prompts
  alone are not presented as an IDOR test.

## Regression and CI

Application fix commit `f6b39880142b001edb166f61eb0b0e7e88477836`:
[CI49549569550](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/49549569550)
PASS; raw job logs checked against the exact checkout. Analytics8/8, MCP8/8,
real password/login/logout1/1 and lifecycle1/1:18/18 total, TypeScript and disabled
build PASS. Native Chromium regression submits the real HTML form, follows the
exact callback, performs PKCE exchange and switches A→B→A in one browser; prior
explicit offline grants remain independently usable. Null-Origin403 is retained.
Local18/18 and TypeScript also PASS. Final documentation-head CI is recorded in
Draft35, so this report does not imply the earlier code SHA is the final HEAD.

## Verified shutdown and remaining release gates

- Operator Stop at13:27:15.404Z verified all grants revoked and organizations OFF.
- Supervisor independently rechecked revocation and killed tunnel/gateway at
  13:27:20.649Z. All three owned process IDs were absent afterward.
- Owned artificial PostgreSQL port55471 cluster stopped cleanly. The endpoint
  health returned530 at13:28:18.702Z, with no active synthetic health response.
- Browser-only Work delegation is unnecessary: both real vendor checks completed
  directly. Configured vendor test entries may remain listed with revoked access
  to the stopped disposable issuer; they have no working grant or network path.

No blocker remains for the requested synthetic acceptance criteria. This is not
Production activation approval. Next14.2.35 network-server advisories remain;
the trial exposed only the allowlisted minimal HTML adapter calling real CRM
handlers, never a Next/RSC/image server. Production dependency remediation,
separate private-store hosting/ACL/retention/key review, directory submission,
Analytics refresh privacy review and existing SSL/roles/Runner gates remain in
the backlog. No real client data was transferred to either AI provider.

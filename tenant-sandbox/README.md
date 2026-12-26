# Independent administrator consent in the CRM

Issue 57, 8099204882. The loopback harness is separate from the hosted service.
TestRezidents retains its issuer, clients, keys, signed authority and pilot pin.
The separate hosted issuer adds /organizations below the pilot issuer and uses
legalhub-organizations-chatgpt and legalhub-organizations-claude with their
respective configured callbacks and PKCE. The organization CRM bridge runs
inside CRM. The MCP handler has private-store access only.

## Hosted admission and consent

In the companion CRM checkout the trusted operator runs `node scripts/tenant-admission.mjs plan` with the protected profile over stdin and action admit. Match the issuer, CRM origin, peer fingerprint, organization, administrator and approval reference. Preserve the reference and submit the same approved target and planHash with `apply`. For removal use action revoke and the original reference with a fresh plan. Never pass the profile on a command line. No new code, SQL or deployment is required per organization.

The admitted administrator opens /settings/ai-connections and selects each provider separately. Use the exact displayed HTTPS MCP URL and client ID. Reports contain only frozen aggregates with suppression. Current access additionally discloses individual results, small groups, financial sums and links. Consent identifies the organization by name. Check connected status after authorization. Revoke in the same settings before offboarding. Do not mix the loopback test instructions below with hosted onboarding.

## What the administrator does in the loopback test

1. Sign in with a personal administrator account. Open Settings → ChatGPT and Claude connections. The normal Next.js settings menu and page show the controls only to an admitted administrator.
2. Select reports or reports plus current data separately for each provider. Reports use the immutable Analytics release, k=5 and joint suppression. Current access explicitly includes small groups, amounts, statuses, responsible staff labels, individual results and CRM links. It excludes contacts, file contents and messages.
3. In the corresponding local provider simulator use the displayed MCP URL and client ID. The OAuth flow uses PKCE and requires another explicit choice. An administrator may grant less than the maximum allowed. Check the organization and provider, then approve. Refresh the settings page to compare allowed scope with actual connected scope. Never paste a loopback URL into a real service.
4. Reducing or revoking a provider invalidates its connections and refresh path atomically. Changing either mode requires a new OAuth interaction for that provider. Other providers and organizations retain access. The approval, grant and connection last up to 365 days. Inactivity limits refresh to 90 days. Access tokens last 5 minutes. An actual role loss blocks requests while the role is absent. Durable offboarding also requires rotating the session version or revoking grants before restoring that role.

## Operator work per new organization

For the isolated example the operator provisions a synthetic organization and personal administrator, matches their immutable identifiers and consent reference to an enabled private Organization row, then includes the same pair and reference in the server-only admission list. That registry is shared by the CRM and OAuth handlers. A third, unadmitted organization is the negative control. A provider selection, authorization or revocation requires no operator or code change.

Enable tenantAccess only with the peer signing public key in canonical SPKI PEM, at the root of BRIDGE_CONFIG and inside MCP_SERVING_CONFIG.config. The signed release must cover the updated configuration and build.
Record organizational approval and verify the administrator, then use the CRM operator command to sign admission of the organization, user and policy reference. The operator can revoke that exact admission. No operator rights are exposed in CRM. An admitted administrator must still choose each provider and scope in CRM and grant OAuth consent. Hosted reports use an immutable encrypted per-organization release. Current reads use a signed CRM request, an active administrator recheck and a read-only transaction. No customer data belongs in CI.

## Reproduction and limits

Use .github/workflows/tenant-consent.yml with a clean disposable PostgreSQL cluster. prepare-current.mjs clones only the empty QA schema into current_fixture for the existing reader. No changes are made to its source guards. The private ledger is in another database. No external provider is contacted.

Chromium uses the real CRM password handler through the local test login adapter. The Next.js development server renders the actual settings pages. Pre-signed sessions are negative controls only. One browser goes A → B → A. Tests use actual OAuth redirects, PKCE, refresh and MCP SDK tool calls against emulated clients. The clock advances by two hours. Case totals include offsetting discrepancies where card payments and journal totals coincide despite mismatched individual cases. A change to one test card invalidates the previous selection and leaves the other tenant unaffected. Generated links are checked as strings without contacting the live domain. No customer data is sent to a provider.

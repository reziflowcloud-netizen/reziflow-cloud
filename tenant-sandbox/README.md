# Independent administrator consent in the CRM

Issue 57, 8098264086 item 2. This candidate runs only on loopback. Nothing is enrolled in production. TestRezidents remains on its signed authority, pin and original CRM bridge. The GitHub workflow has **one job** called tenant-consent.

## What the administrator does

1. Sign in with a personal administrator account. Open Settings → ChatGPT and Claude connections. The normal Next.js settings menu and page show the controls only to an admitted administrator.
2. Select reports or reports plus current data separately for each provider. Reports use the immutable Analytics release, k=5 and joint suppression. Current access explicitly includes small groups, amounts, statuses, responsible staff labels, individual results and CRM links. It excludes contacts, file contents and messages.
3. In the corresponding local provider simulator use the displayed MCP URL and client ID. The OAuth flow uses PKCE and requires another explicit choice. An administrator may grant less than the maximum allowed. Check the organization and provider, then approve. Refresh the settings page to compare allowed scope with actual connected scope. Never paste a loopback URL into a real service.
4. Reducing or revoking a provider invalidates its connections and refresh path atomically. Changing either mode requires a new OAuth interaction for that provider. Other providers and organizations retain access. The approval, grant and connection last up to 365 days. Inactivity limits refresh to 90 days. Access tokens last 5 minutes. An actual role loss blocks requests while the role is absent. Durable offboarding also requires rotating the session version or revoking grants before restoring that role.

## Operator work per new organization

For the isolated example the operator provisions a synthetic organization and personal administrator, matches their immutable identifiers and consent reference to an enabled private Organization row, then includes the same pair and reference in the server-only admission list. That registry is shared by the CRM and OAuth handlers. A third, unadmitted organization is the negative control. A provider selection, authorization or revocation requires no operator or code change.

Hosted onboarding is not available in this branch. Before any real use obtain organizational approval of the scopes, verify the personal administrator and record a policy reference. Provision matching scoped reader access and the eligible aggregate release in the independent store. Install the same approved actor/tenant bindings in the signed authority and the CRM management policy. Register approved callback metadata and persistent keys once for the service. This requires a separate hosted implementation and rollout. Never remove the existing pilot pin or copy test keys, synthetic URLs, development handlers or QA identities to the pilot.

## Reproduction and limits

Use .github/workflows/tenant-consent.yml with a clean disposable PostgreSQL cluster. prepare-current.mjs clones only the empty QA schema into current_fixture for the existing reader. No changes are made to its source guards. The private ledger is in another database. No external provider is contacted.

Chromium uses the real CRM password handler through the local test login adapter. The Next.js development server renders the actual settings pages. Pre-signed sessions are negative controls only. One browser goes A → B → A. Tests use actual OAuth redirects, PKCE, refresh and MCP SDK tool calls against emulated clients. The clock advances by two hours. Case totals include offsetting discrepancies where card payments and journal totals coincide despite mismatched individual cases. A change to one test card invalidates the previous selection and leaves the other tenant unaffected. Generated links are checked as strings without contacting the live domain. No customer data is sent to a provider.

# CRM packaging during the TestRezidents pilot

A Git checkout alone omits the deployed CRM adapter. Keep automatic publication off.
Use Node 24, a full Git checkout containing main 672f3cb and the approved local
CRM source archive used for dpl_9TgySjhqnKZqV7q5SJZQBPcwiJGy. Never point a
deployment at that archive. The staging tool reads exactly two files from it.

1. From the reviewed CRM commit run
   `node scripts/stage-pilot-crm.mjs stage NEW_DIR APPROVED_CRM_SOURCE`.
   Use a new directory outside the checkout. Stop on any mismatch. The only
   additional middleware exception recognised is the exact Stripe lifecycle
   route, which still requires its own separate review and remains disabled.
2. Install the locked dependencies in NEW_DIR first
   (`npm ci --ignore-scripts --no-audit --no-fund`). Return to the reviewed checkout.
   Run `node scripts/check-pilot-adapter.mjs NEW_DIR` with artificial inputs.
   It checks both login handoffs, unknown clients, host rejection, unauthenticated
   POST and disabled behaviour. It cannot grant real access.
3. Build in NEW_DIR with the reviewed lockfile. Run
   `node scripts/stage-pilot-crm.mjs verify NEW_DIR` from the checkout after
   Next build. Confirm the login, demo, notification and bridge handlers exist.
   The historical metadata diagnostic verify97.cjs is not a runtime dependency.
4. Before any separately authorised rollout verify the selected CRM project,
   existing domain, Dublin placement, private TLS client settings, public CA,
   JWT_SECRET, SHARED_DEMO_BINDING, MCP_BRIDGE_ENABLED, BRIDGE_CONFIG and
   scheduler configuration in place without exporting values. Never put MCP
   storage credentials in CRM. Keep both OAuth callbacks and the separate
   authority and MCP deployments unchanged. A change to the signed analytics
   release needs its own matching configuration and approval.
5. Check login, demo restrictions, both consent handoffs and scheduled notifications
   before accepting the rollout. On regression return the alias to the previous
   verified CRM artifact with its compatible settings. Leave SSL enabled.

The tools only prepare and check local artifacts. They never deploy or contact vendors.

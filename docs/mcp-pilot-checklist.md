# One-company Analytics pilot

Sequence privilege attestation guards the object kind inside CASE, independently
of WHERE predicate ordering. Catalog plans may otherwise call the sequence-only
function on a table/index and refuse a valid reader with SQLSTATE42809. Isolated
hosting regression checks alternate scan plans and explicitly rejects granted
sequence USAGE after the fix; no privilege envelope is broadened.

Companion to the December 21 production release runbook in #33 (R6 and R8).
The synthetic CI exercises both client registrations in one company and a
separate control company. This document grants no access or release authority.

## Before opening access

- Verify the deployed revision and rollback target, trusted HTTPS discovery,
  registered public clients, exact callbacks, redacted logs, isolated private
  store, tested key recovery, and restricted database roles. Start with MCP off.
- Check control of the admin recovery mailbox. Password login does not prove
  mailbox ownership. Avoid sending resets to placeholder addresses. Adding a
  second admin leaves the original account's recovery path intact.
- Check who can view each provider chat and whether model improvement is enabled.
  Record the test end date and who will remove pilot conversations independently
  in each account. Grant revocation does not clear provider chat history.
- Record explicit owner consent privately for one company, one named unrestricted
  CRM admin, both provider accounts, the aggregate scope and retention. Never
  grant system owner privileges for this. Pin the organization, consentActorId,
  unique consentReference and immutable releaseHash in the protected manifest.
- Use only approved dated releases with joint suppression and k=5. Leave refresh
  off. Check expected month, asOf and permitted totals independently. Never enter
  client records, credentials, grant IDs or expected answers in a chat.

## Offline comparison before deployment

Run `node scripts/mcp-pilot-preflight.mjs` with private UTF-8 JSON on stdin.
Use a trusted local operator process, without command-line values or shell history.
Never add the private input to Git or CI. The two input fields are:

- `raw` — exact string for MCP_DEPLOYMENT_MANIFEST, including any whitespace.
- `expected` — independently reviewed manifestSHA256, organization, consentActorId,
  consentReference, releaseHash, crmBinding, privateBinding, crmRole, privateRole,
  ChatGPT and Claude. The final two fields are the approved public client IDs.
  Compare against registration, approval and operator records. Copying expected
  fields from the candidate defeats this check. Do not include private keys,
  credentials, connection strings or company records.

Exit 0 confirms one exact match and one callback per provider. Exit 1 means
keep access off and reconcile the records. The command cannot verify consent
authenticity, key custody, deployed roles, live network paths or database contents.
It does not deploy, authorize, activate, issue tokens or connect to a network.

## Confirm the pilot after separate approval

1. Enable the approved pilot and have its designated admin acknowledge sharing
   in Settings → ChatGPT and Claude. Check the organization before each consent.
2. Connect each provider with its own registered Client ID and the displayed
   endpoint. Refresh the list and verify two distinct active entries.
3. In separate empty chats ask each provider to call analytics_catalog and
   analytics_summary for the approved closed month. Match asOf, scope and
   permitted totals with independent evidence and successful server receipts.
4. Revoke one grant. Verify a fresh request is denied server-side while the
   other provider still works. Use only a synthetic second company for isolation
   controls. Reconnection requires fresh consent.

## Stop and record

On mismatch, unexpected disclosure or failed revocation, disable the pilot,
revoke all grants before changing the manifest, verify refusal and record a
sanitized incident. If the management path is unavailable, stop ingress first
and arrange verified revocation before reopening. Prior provider disclosures
cannot be recalled. Record revision, timestamps, outcomes, sanitized receipt
references and remaining scope in the operator handoff. No automatic expansion.

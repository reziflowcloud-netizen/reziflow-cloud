# One-company Analytics pilot

Companion to the December 21 production release runbook in #33 (R6 and R8).
The synthetic CI exercises both client registrations in one company and a
separate control company. This document grants no access or release authority.

## Before opening access

- Verify the deployed revision and rollback target, trusted HTTPS discovery,
  registered public clients, exact callbacks, redacted logs, isolated private
  store, tested key recovery, and restricted database roles. Start with MCP off.
- Record explicit owner consent privately for one company, one named unrestricted
  CRM admin, both provider accounts, the aggregate scope and retention. Never
  grant system owner privileges for this. Pin the organization, consentActorId,
  unique consentReference and immutable releaseHash in the protected manifest.
- Use only approved dated releases with joint suppression and k=5. Leave refresh
  off. Check expected month, asOf and permitted totals independently. Never enter
  client records, credentials, grant IDs or expected answers in a chat.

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

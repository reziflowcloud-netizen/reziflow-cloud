# Issue57 pilot controls, manifest and provider preparation

Preparation based on integrated reference68fd63e2ee09aa7b09a1eeb6257f35b902631846.
No live provider connection, consent, login, token issuance, cloud query, release
publication, key change or deployment performed. Previously accepted real vendor
trial is not repeated. MCP stays OFF. Staged single-pilot owner approval persists;
this document does not expand it or replace missing independent evidence.

## Independent closed-month control fixture

[Hand-authored ledger](issue57-synthetic-control-ledger-20261222.json) is an OFFLINE
artificial example, not a seed, manifest, live CRM audit or approved pilot result.
It uses no actual pilot IDs or private database bindings. November2026 Warsaw is
closed at its fixed December22 asOf; its UTC boundaries explicitly account for
Warsaw time. A has10 Leads (5Facebook +5Instagram), B has5 manual Leads, no
conversions. Every nonzero Lead/source/status/converted atom has at least5.
The separate A Case/Task groups have5 November and5 outside-window records:
monthly active/open5 versus current inventory10. This catches accidental use of
current totals as monthly cohorts. Documents ready is5/5 monthly and5/10 current.
Empty B document denominator is unavailable, not zero or suppressed. It is not a
historical organizational snapshot. Group counts are manually specified, not
copied from a candidate response or derived by hashing its output.

The ledger is review material only. It must not be loaded into Production under
this preparation scope. Real approved synthetic-pilot controls remain PENDING:
the actual reader has NOLOGIN and no authorized closed-month publication occurred.
Do not label the offline A10/B5 expectations as the actual pilot's results.

For eventual independently authorized publication, a reviewer checks the synthetic
target/approved actor first, records bounded same-tenant groups and UTC boundaries
privately, accounts for all12 months plus outside-window Case/Task atoms and
client-origin complements, and manually approves allowed totals/states. A family
with any small nonzero atom remains wholly suppressed. Never seed or edit data
just to force a desired visible total. Reuse existing PostgreSQL privacy tests for
cross-family/cohort complements; a hand fixture cannot establish actual DB state.

Small-organization utility remains limited: uniform5 may disclose5, split5 may
suppress the family, and a count1..4 remains suppressed. No lowering k=5, wider
window, automatic re-release, refresh schedule or alternative privacy mechanism
is approved. Mutable status/inventory is frozen at first asOf. Regular refresh
remains a separate complete-disclosure-history privacy review.

## Protected manifest assembly order and missing records

| Record | Independent source | Current state |
| --- | --- | --- |
| Approved company, personal admin, excluded shared login | Privately verified owner scope plus independent DB identity reconciliation | Previously verified; retain private protected records |
| Actual closed month, all-family states/totals and asOf | Independent synthetic-target review before publication | PENDING, offline ledger is only an example |
| Canonical organization-v2 payload and releaseHash | Reviewed publisher result compared to independent controls | PENDING; never use candidate output as its own expected truth |
| Manifest CRM/private URL-routing digests and role names | Independently approved exact connection targets and reviewed role profiles | PENDING exact manifest reconciliation; these are not the physical hashes from H1 |
| Physical CRM/private database separation and strict TLS | Separate protected own-connection identity/TLS evidence | Existing evidence has scoped limits; CRM reader LOGIN/both-leg TLS gate remains |
| Two public client registrations and exact callbacks | Each actual provider's management screen and server registration | PENDING for this pilot; do not assume earlier trial IDs |
| Provider privacy settings, viewers, end date and cleanup owner | Actual account/workspace controls plus explicit owner decision | PENDING |
| Consent reference and protected exact manifest bytes/digest | Independent owner-approved assembly after preceding records | PENDING |
| Release/disclosure pins/manifest custody | New encrypted archive generation and actual downloaded-copy recovery | PENDING; current key archive does not contain nonexistent future pins |

Use existing scripts/mcp-pilot-preflight.mjs only with private stdin. It compares
exact bytes/hash, one approved pilot, independently supplied actor/consent/release/
physical bindings/roles and exactly two callback-bound client IDs. Existing tests
already reject forged expected records, swapped callbacks, second company, digest
substitution, extra fields and oversized input. Do not generate a real-looking
manifest with dummy hashes, and do not install the example as a runtime manifest.
Offline PASS cannot establish consent authenticity, live roles, privacy or TLS.

The two manifest binding fields are URL-routing digests, not physical cluster
identities. Do not copy the H1 physical binding into crmBinding/privateBinding.
Matching routing hashes also do not attest credentials or TLS options; the
separate live role/separation and strict-TLS checks remain mandatory.
[Exact evidence contracts and assembly dependencies](issue57-pilot-evidence-contract-20261222.md).

## Current official registration compatibility review

Checked December22 against official docs. Keep manually preregistered public
OAuth clients and S256 PKCE; no DCR/CIMD implementation is required merely because
those are now available alternatives. No shared API key authentication. OpenAI
expects resource metadata, canonical issuer, advertised S256 and resource/audience
binding. For fresh ChatGPT registrations the stable callback is conditional on
RFC9207 issuer-response support; otherwise management can show a callback-ID
specific URI. Copy and compare its exact URI; never wildcard or silently broaden
the server allowlist. [OpenAI OAuth documentation](https://developers.openai.com/plugins/build/auth).

Source review confirms actual hosted discovery comes from oidc-provider, not
hostedDiscovery() reference helper. The actual provider advertises issuer-response
support. Existing tests/mcp-e2e.mjs verifies true metadata AND exact issuer on both
success and consent-denied callbacks; hosted test verifies exact issuer on success.
Thus there is no confirmed live issuer-support defect. The reference helper is
now synchronized to that property, with an offline test and an additional actual
hosted-discovery equality assertion. No OAuth server behavior or callback scope
was changed. Exact final-head hosted CI remains required before release; unit
metadata assertions alone are not proof of actual OAuth responses.

Claude supports a manually registered client under its own-client OAuth option
with exact https://claude.ai/api/mcp/auth_callback. It requests offline_access when
advertised; current implementation requires explicit consent and rotates refresh
tokens. Claude cloud must reach standard HTTPS443; local browser reachability
does not prove vendor ingress. Team/Enterprise connector administration and
individual member consent are distinct. [Claude official setup](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).

## Privacy and retention decisions before any disclosure

Record actual provider account/workspace class privately, authorized viewers,
model-improvement setting, sharing/memory settings, organization administrator
policy, pilot end date and who removes conversations. Do not infer settings from
a paid subscription, assume business policies apply to consumer accounts or
interpret grant revocation as erasure at the provider.

ChatGPT personal-account data controls and organizational defaults differ; feedback
can have different treatment. Verify the actual workspace. [OpenAI data controls](https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt),
[consumer/business distinction](https://help.openai.com/en/articles/7039943-how-openai-handles-data-in-consumer-services).

Claude consumer model-improvement choices and connector content have distinct
rules; copies of content into conversations and feedback may change treatment.
Do not rely solely on raw-connector exclusion. [Anthropic training policy](https://privacy.claude.com/en/articles/10023580-is-my-data-used-for-model-training).
Removal from visible history is not immediate backend erasure and exceptions
apply. [Anthropic retention policy](https://privacy.claude.com/en/articles/10023548-how-long-do-you-store-my-data).
Set a concrete local test end date/cleanup owner; record actual provider policy,
not an invented guaranteed erasure date. No personal provider settings were read
or changed in this task and no consent was created.

## Ready versus blocked

Ready: independent artificial control ledger, explicit distinction between monthly
cohort and current inventory, existing strict offline manifest checker, current
official registration/privacy review, reference metadata consistency fix.
Offline manifest suite4/4 PASS locally. Existing real-response issuer tests reused.

Blocked before actual disclosure: CRM both-leg TLS and reader LOGIN; actual
synthetic-pilot independent controls/published immutable release; exact live client
registration; owner privacy/retention decisions; manifest/disclosure-pin assembly,
recovery custody and hosted ingress/runtime validation. None of these blocks
continuing separate TLS preparation. No additional subscription is needed for
this preparation, and no new actual vendor trial is claimed.

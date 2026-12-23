# Issue57 pilot evidence contracts and remaining assembly gates

Offline source review only, based on integrated reference
03e2f5cb5db17d446003cf82643a149eaaadba5c and operator7e6ba826f01cb962a8f490ce48d4f278645a1d9e.
No manifest, pin, consent or registration was generated. No credentials, account
controls, CRM records or databases were read. H1/vendor/Stripe tests not repeated.

## Distinct evidence with distinct meanings

| Evidence | Actual contract | What it cannot establish |
| --- | --- | --- |
| Manifest crmBinding/privateBinding | SHA256 of URL hostname, explicit port or5432, pathname and decoded username, joined by a pipe | Physical DB identity, password validity, TLS options, live role rights or separation |
| H1 expected physical binding | Protected independently known cluster-system-identifier/database-OID hash, verified by the bounded own-metadata probe | The manifest URL-routing digest, deployed CRM Sensitive values or Next function layout |
| Runtime assertSeparateFrom | Both own identities contain valid database OID and cluster identifier; their pair must differ | Equality to the independently approved physical targets; this runtime check proves difference, not target pinning |
| Runtime assertHostingRole | Exact current/session role, no privileged flags/membership, reviewed extra-rights refusal | Valid consent, provider account settings or approved release contents |
| Immutable releaseHash | Organization/release-key-bound canonical payload digest | Independent correctness of that payload or permission to refresh/reissue it |
| Offline PILOT_MANIFEST_MATCH | Exact raw-byte digest plus independently supplied actor/company/consent/release/bindings/roles and two callback-bound client IDs | Authentic consent, live registration, physical identity, data correctness, backup custody or deployed TLS |

Source proof at the reviewed reference: hostingConfig.mjs line25 defines
databaseBinding; line34 compares its two values with the manifest. The function
does not include password or query parameters. Password/TLS option changes can
therefore leave its digest unchanged; a port/mode/username change can alter it.
The SHA256 text format alone does not distinguish it from a physical binding.

releaseStore.ts lines18-29 independently compare actual cluster/database pairs.
hostingRoles.ts lines2-32 perform live role checks. mcp-pilot-preflight.mjs
lines33-49 compare exact manifest bytes and independent expected fields offline.
These are separate gates, not interchangeable receipts. Source references:
[URL binding](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/03e2f5cb5db17d446003cf82643a149eaaadba5c/src/lib/mcp/hostingConfig.mjs#L25),
[physical separation](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/03e2f5cb5db17d446003cf82643a149eaaadba5c/src/lib/analytics/releaseStore.ts#L18),
[offline checker](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/03e2f5cb5db17d446003cf82643a149eaaadba5c/scripts/mcp-pilot-preflight.mjs#L33).

## Assembly order after the separate SSL gates

1. Reconcile independently approved target/role records, actual CRM/private
   physical identity and strict TLS. Preserve those physical receipts separately.
   Derive routing digests privately from the reviewed exact connection topology;
   do not infer targets from a candidate manifest or use owner credentials.
2. Independently review actual approved synthetic-company closed-month controls
   and all relevant cross-family/outside-window atoms. Publish the approved first
   immutable payload only through the separately approved publisher procedure.
   Compare the result with those controls; do not make output its own expectation.
3. Use Analytics55 first and actual released main for the reduced MCP candidate.
   Preserve shared-demo restrictions/dependency fixes; extend PR59 inventory for
   the extra clients and pages adapter explicitly. Reference54 and canary60 are
   not directly mergeable release candidates. Rerun affected exact-head CI.
4. Reconcile each actual provider's exact Client ID/callback and issuer-response
   support with the server allowlist. Retain the December22 registration review;
   no wildcard callback, DCR expansion or new trial is required by this document.
5. Record actual account/workspace class, authorized viewers, sharing/training
   controls, concrete end date/cleanup owner and consent privately. Existing
   staged owner approval persists; it does not fabricate these missing facts.
6. Only after independent records exist, assemble exact manifest bytes and
   trusted comparison input. Run the existing stdin-only checker, create the new
   encrypted custody generation for real pins/manifest, and verify downloaded
   recovery. The existing key archive cannot contain future nonexistent records.
7. Deploy OFF only after release gates. Activation, actual provider requests and
   independent revocation need their applicable scope and live receipts. H1
   private-metadata PASS neither satisfies these tests nor requires repeating
   the previously accepted synthetic vendor trial.

Preparation currently complete: offline control example, strict checker,
registration/privacy source review and H1 artifact proof. Genuine missing facts
remain deployed CRM/external-client closure, approved Runner/client/Enforcement
windows, actual approved pilot controls/release, live registration/settings/
consent and resulting pins/custody. Do not seed, broaden rights, lower k=5, enable
refresh or publish a dummy manifest merely to replace a PENDING state.

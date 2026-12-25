# Rebuild the TestRezidents baseline

The [December 25 operator report](https://github.com/reziflowcloud-netizen/reziflow-cloud/issues/57#issuecomment-8063735220) is the evidence for deployment. This candidate only rebuilds code locally. It never uses an operator profile, queries a tenant, refreshes a grant, deploys or migrates.

| Role | Git source | Reported artifact |
| --- | --- | --- |
| CRM lists + PATCH, #97 | 406b30733e9e46288c4cdd87a4ae4e9ceee224a8 | dpl_CSeewRtcoznGYx3QJJ8kJLXpVohP before consent update |
| CRM with adapter | above plus serving/crm.mjs from 17a41ffeeec407a70b3b049b57350e045dddb8fb and scripts/pilot/route.js | dpl_9NscBxYbRnoazHLg8tksCkiiyzH7 |
| Authority | 17a41ffeeec407a70b3b049b57350e045dddb8fb | dpl_2gMw6JX2tziTZiPLhX6nQwd2eHmy |
| MCP | fbc3e2d2777bc3969d612a16d79eb9119e8fefcf | dpl_D8jvMxFoBeZJ4Hmz7upicvVqhfpL |

## Isolated reproduction

Use a clean checkout with all three Git objects (fetch PR #96 and #97 if needed). Keep the references reachable when pruning branches. Use Node 24.14.0, x64, Git and tar, with no app configuration. Use a fresh path outside the checkout. npm and Prisma require public dependencies or a warm cache. Example for Linux CI:

```sh
export NEXT_TELEMETRY_DISABLED=1
export DATABASE_URL=postgresql://synthetic@127.0.0.1:1/never_connect
root="$(mktemp -d)/pilot"
node scripts/pilot/rebuild.mjs "$root"
node scripts/pilot/test.mjs "$root"
npm --prefix "$root/crm" run build
node scripts/stage-pilot-crm.mjs verify "$root/crm"
node scripts/pilot/verify.mjs "$root" isolated
(cd "$root/crm" && node tests/framework-artifacts.mjs)
```

By default disposable public keys replace only the two compiled verification roots. Never promote this test package. The drift test deliberately corrupts and restores individual files in the marked synthetic fixture. To compare exact shipped JavaScript instead, pass the independently preserved, hash-pinned **public MCP index.mjs** as a second argument to rebuild in a different new directory, skip test.mjs and select exact in verify.mjs. This reads two public keys from code without executing it. No keys are stored in the repository.

The builder reconstructs the adapter with bundled zod and external jose. It canonicalizes the original dependency path in esbuild comments and requires the original SHA-256. It verifies all CRM sources, both Git trees, the single runtime delta from authority to MCP, route selectors, Linux Prisma engines, schemas, manifests, CA and launchers. Next build IDs, generated platform paths, upload archives and signatures are outside byte comparison. The production-only expired release-check wrapper is deliberately omitted. The permanent MCP launcher comes from the same commit's pack-split. Future deployment identities require fresh signatures. Do not copy sealed settings, receipts, environment files, project links or deployment directories to a new build.

## Next release and rollback

1. Keep #96 as a separate service source. Keep #97 intact, skip #94/#95 and keep billing isolated. For main synchronization start from a non-deploying branch at current main. Review the #97 delta once, then apply these packaging changes and stage the verified overlay. Rebuild and compare the five speed paths before layering reviewed fixes. Keep the two helper branches reachable. Do not merge the Draft chain. First disable automatic production publication under separate approval or keep the integration branch unmerged. A plain Git build of main still lacks the adapter.
2. For a separately reviewed CRM candidate containing these helpers use `node scripts/stage-pilot-crm.mjs stage NEW_DIR VERIFIED_BASELINE/crm`. Install the candidate lockfile, run check-pilot-adapter against NEW_DIR, build and run the stage tool in verify mode. Changed speed paths or authentication files require explicit re-review and pin changes. Check synthetic shared demo login, mobile/desktop filters, PATCH 409, rollback, notifications and anonymous bridge on both clients. Run the #96 testrezidents workflow for any service change, covering aggregate-only reports and guide, scoped detail consent, cross-tenant refusal, refresh and per-client revocation.
3. Preserve existing CRM domain, Dublin placement, private TLS, JWT, demo binding, bridge, callbacks and scheduler settings. CRM gets no private MCP store. Before a separately authorized rollout compare actual aliases against the report. Do not switch a mismatched pair. Stage without changing aliases, validate actual artifact digests, pins, receipt and health. Watch idle Pooler occupancy during turnover. Do not change limits.
4. For a CRM regression return to the last compatible CRM artifact with its settings. The pre-consent #97 package lacks per-client management, so keep the current overlay for future CRM rollback. For MCP-only regression the prior signed dpl_HqUZDwmp9T99HPwiJeL9mpMCCxcA uses the same authority but loses incremental ChatGPT consent. A full historical #91 rollback requires the matched MCP dpl_FxLwsJYu1JhYrShG6yPDdsPbZX5B and authority dpl_baJgzw1HSe6uDWvPSj9XF7nFRXxW and restores aggregate-only behavior. Do not reuse detail grants for older scopes. Recheck both handoffs and revocation without changing demo or TLS settings.

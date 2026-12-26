# TestRezidents main candidate and rollback

[Issue #57 release evidence](https://github.com/reziflowcloud-netizen/reziflow-cloud/issues/57#issuecomment-8066808254) supersedes the older baseline below. The CRM branch already descends from main at 672f3cb2301c27ab1a4963cf912dd6378a14a4a0. Keep #98 separate and reachable. Do not reapply #97, #99, #100 or #101.

| Component | Released source | Deployment |
|---|---|---|
| CRM #102 with #98 adapter | 698d128d991a9fcf5ccb2891851d8135a39debff | dpl_A219LCZpTX7ck8wxa58KLS5iyHj4 |
| Authority #98 | 6b5734235d13574a1976427d36d27ea234b83cea | dpl_ETQkKgKYDzjpLxjrdWrDNPXxAefC |
| MCP #98 | 6b5734235d13574a1976427d36d27ea234b83cea | dpl_G1juK7J3WCTDbuFhMM6DZhTCxAJW |

## Offline build

Use a full clone including #98, Node 24.14.0, Git and tar. Keep automatic publication disabled. A plain Git checkout lacks the generated bridge. The candidate gate compares runtime inputs against the released CRM and accepts only the reviewed conference demo route, visitor policy and middleware changes. It pins the bridge, middleware and both service bundles independently.

```sh
export NEXT_TELEMETRY_DISABLED=1
root="$(mktemp -d)"
node scripts/pilot/rebuild.mjs "$root/build" --candidate
node scripts/stage-pilot-crm.mjs released "$root/live" "$root/build/crm"
node scripts/stage-pilot-crm.mjs stage "$root/main" "$root/build/crm"
npm --prefix "$root/build/crm" run build -- --webpack
node scripts/pilot/candidate.mjs "$root/build" isolated
```

The two clean CRM directories include the verified overlay without copying dependencies, deployment links or local settings. For independent reproduction of the release, use --released instead of --candidate and append --released to the candidate.mjs command. For exact code verification supply the preserved public #98 MCP index.mjs as the second rebuild argument before the flag and use exact instead of isolated. The default uses disposable verification keys. Never publish test bundles.

Compared with the stored release archives, the clean released CRM omits the CLI version log, authority matched, and MCP uses the permanent launcher without the time-limited operator probe. No signatures, deployment environment or operator credentials are copied. Source checks cannot guarantee identical generated build IDs.

## Recovery

For a future CRM-only change, retain the three released versions above with their original settings. To undo the entire #102 and #98 release, use the three matched deployments below. Preserve the existing domains, Dublin placement, private TLS, bindings, consent, keys and scheduler settings. Verify live aliases and rollback availability before any separately authorized operation. Never pair authority and MCP from different releases. Check both clients, demo isolation, bridge management and pool capacity after any switch. No data reversal or payment replay is part of this procedure.

## Previous matched release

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

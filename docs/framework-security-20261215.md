# CRM framework security preparation — 2026-12-15

Independent Draft from released main3bfbb18f0af614d6849667308f046679eb95000e.
No deployment, Production environment/schema/role change or migration.

Turbopack also exposed a whole-workspace tracing hazard through the notification
CLI's dynamic checkpoint path. The shared bounded scheduler core is now free of
filesystem/CLI/environment access; only the operator CLI supplies its original
atomic file adapter. QStash uses the same core through its in-memory adapter.
Notification behavior/guards are unchanged. CI inspects real build traces and
standalone output and rejects packaged .qa, secret env or maintenance files.

Next14.2.35 is unsupported and its lockfile reports critical/high advisories.
Prepared Next16.5.3 (current npm latest on2026-12-21) with React/ReactDOM19.3.1, compatible
React19 types and Node24 (existing Vercel runtime). Browserslist4.29.6,
baseline-browser-mapping2.11.44, selector-parser6.1.6 and source-map-js1.3.0
remove the reported related dependency findings. All are locked; npm audit after
the change reports0 known vulnerabilities, including development dependencies.

Migrated request cookies, dynamic params/searchParams to the supported async
APIs using the official16.5.1 codemod, followed by manual review. Fixed codemod
ASI hazards at profile-cookie writes and typed internal route delegation.
React ref types/initializers updated without changing autosave/message policy.
The legal-page re-export uses no request props and needed no transformation.
Next adjusted JSX/types configuration. Existing middleware auth/CSRF/demo guards
remain; the deprecated middleware filename is still supported. No experimental
Go routes, cache components or new shared tenant cache were enabled.

Local validation: TypeScript, full DB-write-free production build,63 policy/route
models,11 actual PostgreSQL assignment/conversion tests and actual built-CRM
browser regression PASS. The browser signs in with an artificial password,
checks Secure/HttpOnly cookies, authenticated pages, profile cookie refresh,
foreign-tenant404, CSRF403 and logout; no presigned browser session substitutes
for login. Existing release CI additionally exercises bulk atomicity, comments,
MOS/checklists, restore/lock guards and54 theme/language/viewport combinations.
Final exact-head workflow evidence is recorded on the Draft PR.

December21 follow-up: the December15 security release is published in16.5.2;
the current stable16.5.3 includes it and subsequent backports. The lockfile now
pins16.5.3. The former unpublished-patch gate is closed by the actual dependency
update, subject to the exact-head CI and separately approved release. Audit0 is
supporting evidence rather than the patch proof. Default build output remains
.next outside public; private-artifact/CA tracing is tested. No Server Actions,
custom streaming GET producers or next/font imports were found in this CRM.
The landing page uses next/image, so the image fixes remain applicable and are
included rather than waived. Application handlers/layouts retain their own live
authorization; middleware is not treated as the sole authorization boundary.
No production exploitation probes were run. Recheck advisories before release;
use this patched deployment as rollback baseline after approval.

References:
- [Official December notice](https://nextjs.org/blog/upcoming-nextjs-security-release-december-2026)
- [Published December security release](https://nextjs.org/blog/december-2026-security-release)
- [Stable16.5.3 backports](https://github.com/vercel/next.js/releases/tag/v16.5.3)
- [Next support policy](https://nextjs.org/support-policy)
- [Next16 migration](https://nextjs.org/docs/app/guides/upgrading/version-16)

Release this security baseline first, integration OFF. Then build/test the union
with Analytics34, MCP35 and atomic deletion36. Feature rollback should return to
this patched baseline once approved, preserving additive schema/private ledgers;
neither an automatic rollback nor a destructive down-migration is prepared.

## Public CA packaging follow-up

The official Supabase prod-ca-2021 public root certificate is now pinned in certs/supabase-prod-ca-2021.pem, exactly matching the already approved protected Direct CA (SHA256 fingerprint807025AD50D4ED219D2C9C7D299C004F824EB00CF7F65AFEF607D07B72E6CAFA, valid through2031-04-26). No private key or protected profile is copied. Narrow outputFileTracingIncludes explicitly packages this file; actual source and standalone auth/MCP API traces must contain the same pinned certificate. Environment URLs and TLS policy are unchanged. The absolute runtime CA path, native public-root chain for Pooler and any newly created private project CA still require approved staging verification before changing Sensitive URLs.

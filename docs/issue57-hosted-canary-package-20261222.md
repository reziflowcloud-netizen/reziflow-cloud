# Issue57 - inactive standalone hosted TLS canary package

The packager/tests perform no deployment, environment installation, database
request or provider call. The CRM app/routes are not bundled. A separately
owner-authorized H1 window subsequently passed and was cleaned up; see
[actual hosted evidence and limits](issue57-hosted-tls-validation-20261222.md)
and [sanitized receipt](evidence/issue57-h1-hosted-tls-20261222.json).

Run after npm ci and prisma generate from an exact reviewed clean source:
`node scripts/security/build-hosted-tls-canary.mjs hosted-tls-canary-<unique-name>`.
Only a new work/ child is accepted. Existing output, traversal, changed/untracked
public inputs, trace warnings, symlinks, unknown trace files, unexpected Prisma
version and missing native engine refuse. No overwrite or deletion is attempted;
retain partial failed outputs for inspection and choose a new reviewed name.

Next's existing bundled @vercel/nft traces the standalone adapter/factory and
locked Prisma5.22 runtime. Only approved source/public package files, the pinned
public CA and narrowly allowlisted Prisma module paths may be copied. Build,
private, QA and work trees are excluded. No profile/environment value is read.
The source receipt records exact Git HEAD, actual file hashes and its digest,
platform and Linux readiness. A Windows artifact is explicitly NOT Linux-ready;
regenerate and verify on Linux before any authorized prebuilt upload.

The generated .vercel/output follows [Build Output API v3](https://vercel.com/docs/build-output-api/configuration):
one tls-readiness.func, all other paths404, no static CRM assets or app functions.
The [Node function config](https://vercel.com/docs/build-output-api/primitives)
uses nodejs24.x, launcherType Nodejs, Dublin, maxDuration60 and no baked environment.

The HTTP adapter reads configuration only on a request. Missing config or
Production environment returns404. It rejects non-GET/body/query/other paths,
does not consume bodies and logs nothing. Only Authorization is passed to the
factory; its bearer token SHA256 comparison, lifetime, strict CA/hostname, private
runtime identity/binding, read-only metadata and concurrency guards remain intact.
Source revision is taken from the bundled receipt, never supplied by a caller.

Future protected per-deployment configuration must supply only:
VERCEL_ENV=preview, TLS_CANARY_NOT_BEFORE, TLS_CANARY_EXPIRES_AT,
TLS_CANARY_TOKEN_SHA256, TLS_CANARY_EXPECTED_BINDING,
TLS_CANARY_APPROVED_HOST, TLS_CANARY_APPROVED_USERNAME and DATABASE_URL for the
existing private runtime role. The raw bearer is never an environment setting.
No owner/CRM fallback. Explicitly mask inherited unrelated Preview secrets in the
reviewed deployment request; the offline bundle itself cannot prove that masking.

Three local packaging/refusal checks PASS, including traced-file byte hashes,
output overwrite refusal, forbidden file/path checks, single-function/fallback
configuration, packaged Prisma version and production-disabled HTTP behavior.
Packaging alone implies no hosted runtime/TLS result. Dedicated Draft60 exact
0a42d49ebe94f51744a40bd2787e5fc86f957dac passed18 Linux checks and the separate
actual H1/teardown. That branch must NEVER merge into main; its branch-local
custom build replaces CRM output with the single diagnostic function.

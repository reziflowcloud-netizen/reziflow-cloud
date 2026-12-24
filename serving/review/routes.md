# Split host and route checks for #91

The existing #88 package stays OFF. These new artifacts are built in separate
empty temporary directories only. No package is published or uploaded. See
[Vercel Build Output API](https://vercel.com/docs/build-output-api/v3/primitives)
and [route configuration](https://vercel.com/docs/build-output-api/v3/configuration).

* MCP output contains a Node 24 function, x64 RHEL OpenSSL 3 Prisma engine,
  private-only generated client and lock-verified dependencies. The function
  is mounted under /api/legalhub/ on its dedicated origin. The launcher
  additionally maps GET-only path-based OAuth discovery requests to the
  provider's canonical mounted endpoints. Unknown external paths fall
  through to 404. Request streams are passed directly without helper parsing.
* CRM output is **only a fragment for review**, with /bridge and /decision
  on the existing authenticated login origin. Merge those two rules before
  catch-all routes only after approving the CRM trust model. Never replace
  the CRM project output or expose an independent login. No authority
  credential is configured here. The alternative native adapter requires
  its own review before substituting a handler.
* The isolated CI archive adds the native and target binary names during
  client generation without changing tracked schemas. The two build trees
  contain only their respective drivers. Full output hashes include Node
  launchers and manifests. The signed handler digest alone does not cover
  the launcher, installed packages, route order, CA or native engine. The
  release authority must independently bind the complete delivered output
  to the reviewed deployment before issuing a receipt.
* Run node tests/managed/routes.mjs serving/unprovisioned after the isolated
  CI build. It checks paths, blocked cross-host aliases, query preservation,
  exact launcher exports and HTTP OFF behavior from both isolated packages.
  Children run with only PATH. This is a local HTTP simulation. Actual
  Vercel rewrite behavior, injected headers, proxy trust, raw stream,
  certificate chain and successful discovery still need hosted verification
  under separate approval. No vendor requests or activation are implied.

## Environment inventory

[Vercel system variables](https://vercel.com/docs/environment-variables/system-environment-variables)
are conditional on project settings. The deployment and project IDs are
runtime inputs. Region is runtime-only. Environment, target, URL metadata,
project name, skew indicator and the enumerated Git metadata may also appear.
The worker uses exact names and a signed digest. CI, previous Git SHA and
hash salt are build-only. The automation bypass secret must stay out and
an OIDC token is not accepted as a runtime environment variable. Review
separately any platform OIDC header or identity privileges. Never sign a
workload capable of retrieving operator credentials. Do not expose headers
or values in telemetry.

These docs do not guarantee an exhaustive process environment, a particular
set of operating-system variables or the actual inputs of either project.
Before admission obtain independent inventories for both build and runtime
including shared sources and integration-provided variables, deployment
assignment, fixed region and TLS configuration. If actual names or values
differ, fail closed. Review unfamiliar names individually before changing
code or issuing a replacement proof. Do not rely on wildcard prefixes,
runtime self-reporting or assumed defaults. No live inventory was queried.

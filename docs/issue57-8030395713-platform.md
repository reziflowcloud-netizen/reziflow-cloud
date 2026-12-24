# Issue57 / 8030395713 — platform facts and bounded existing-capacity alternative

This report covers public official documentation and new standalone offline preparation helpers. It does not inspect a live project, credentials, database or external endpoint. Accepted PR79 `e04c8150fe119f28cfe9cf2af47597fd80207311` and its application code remain unchanged. Root coordination owns the separate one-window technical receipt; this report cannot turn any live UNKNOWN into PASS.

## Deployment binding is a design task, not a proven platform restriction

Vercel documents deployment ID, project ID and Git commit variables at build and runtime. System-variable exposure must be enabled for the selected project. A Vercel-hosted build can therefore generate a deployment-specific artifact and compare it with its serving runtime; precomputing the future deployment ID or editing an already-ready deployment is unnecessary. Actual selected configuration and packaging remain unverified. [System environment variables](https://vercel.com/docs/environment-variables/system-environment-variables).

The supported recipe uses a Vercel-hosted source build. Locally generated `--prebuilt` output lacks these system inputs during its build; that mode is deliberately refused by this helper. The custom deployment-ID option described for prebuilt Skew Protection does not prove the actual platform deployment identity required here. [Vercel deploy: prebuilt caveat](https://vercel.com/docs/cli/deploy#when-not-to-use---prebuilt).

New `scripts/security/mcp-hosted-build-binding.mjs` demonstrates this recipe without reading process environment or writing files: it takes explicitly supplied approved project/environment/source/policy pins and synthetic platform build inputs, produces a canonical immutable identity artifact with `enabled:false`, and verifies its digest and every runtime identity field. Missing inputs, prebuilt custom IDs, altered source/project/revision/policy, noncanonical JSON, extra fields and activation fields refuse. It contains no keys, profile credentials or capacity receipt.

This is a preparation helper, **not application integration**. A reviewed follow-up must package/import it only in server/edge code, bind the private policy without exposing it to clients, retain artifact checks and compare actual runtime values. It must not rewrite a previously verified capacity receipt to claim eligibility for a new deployment. The existing profile parser is unchanged; no ready deployment, environment or platform setting was changed.

## Fleet capacity remains UNKNOWN

Current public Vercel Functions documentation describes automatic scaling. It does not establish a small owner-configurable upper bound on every credential-bearing Node isolate across all current/old/warm/draining revisions of this selected project. This is absence of qualifying evidence, **not proof that Vercel cannot support any suitable topology**. `hard-instance-admission-v1` is the proposed LegalHub design's contract, not the name of a documented Vercel feature. [Function limits](https://vercel.com/docs/functions/limitations).

A pool is shared inside one function instance, while each additional instance creates another pool. `attachDatabasePool` manages idle connections and suspension, not a credential-set-wide admission semaphore. A pool size, request rate limit, build concurrency, one region, observed session count or approximate PostgreSQL role limit therefore does not alone satisfy the existing design. [Database pool management](https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package#database-connection-pool-management).

## Concrete alternative: one supervised pilot on existing owner hardware

The lowest-cost alternative candidate uses the existing owner computer for **one bounded pilot session**, with one protected supervisor as sole custodian of the dedicated credential set. It uses no new paid service. A future separately authorized canonical HTTPS tunnel/ingress can front that process; no tunnel or provider is started here. Computer shutdown interrupts service, so this is not a permanent Production uptime solution.

The supervisor must own one fixed private local filesystem root for the whole credential set and every revision. Its immutable manifest pins that scope and the allowed entrypoint hashes. It reserves one durable exclusive slot **before** any private input or database client is loaded. A second process/revision refuses. The claim remains occupied after crash, unknown state, stale PID or elapsed time; there is no TTL takeover. Credential copies or launchers outside that authority, a different root for the same credentials, network filesystems and unknown custody make this topology ineligible. This authority is an operator/OS custody requirement, not something a JSON declaration proves.

For one eligible Node isolate, unchanged pools auth1 + reader1 + private2 imply CRM2 / private2 serving connections; the publisher still requires NOLOGIN and zero active serving sessions. Real headroom and the same/distinct physical target rules still require their own technical evidence. The alternative does not fix a missing authorized identity, unqualified TLS route or unknown database capacity.

New `scripts/security/mcp-supervised-admission.mjs` is an executable narrow primitive for that supervisor:

- An exclusive, fsynced credential-set-wide claim precedes its pinned entrypoint's child process. Canonical directory/root identity, fixed manifest hash, exact scope/revision, entry hash and claim identity/content are rechecked.
- It owns the actual child handle and records that child's exit event; a caller-supplied PID or an exit assertion cannot release the slot.
- Exit alone does not release. A trusted future metadata observer must return zero auth/reader/private/publisher sessions bound to the exact run, scope, manifest, child and observed exit. Nonzero, foreign or unknown proof preserves the claim.
- The observer has a five-second bound. Timeout and late completion cannot release, retry or delete a held claim. Only a matching child exit plus bound zero-drain can remove the exact owned claim and admit a replacement.

The primitive deliberately starts only a hash-pinned synthetic entrypoint with closed noncredential system inputs. It does not load application keys, contact PostgreSQL or implement real custody/ACL verification. Reviewed application integration still needs the actual bounded Windows Job supervisor, independent maximum-window stop, real own-session drain observer and a separate explicit canonical trusted-ingress mode; do not pretend to be Vercel or repurpose the old77 loopback-only/test-transport mode. Same-origin HTTPS, secure cookie, actor/tenant checks, strict CA/hostname, consent/revocation, immutable releases, k=5 and suppression remain required. These are concrete remaining implementation/eligibility tasks, not facts already established by this primitive.

## Synthetic execution

`node --test tests/mcp-hosted-build-binding.mjs tests/mcp-supervised-admission.mjs` — **9 passed, 0 failed, 0 skipped**, 6.714 seconds.

The tests execute owned fake Node children and competing supervisor processes. They prove cross-revision refusal, matching exit/drain release and replacement, foreign/nonzero/unknown/timeout/late-observer refusal, persistent claim after a separate supervisor exits before startup, and wrong scope/manifest/revision/entry refusal. The observer values are explicit synthetic fixtures; no real PostgreSQL drain is claimed. Known fake test files are removed nonrecursively only after every owned child exits. No real credentials, databases, tunnel, provider, storage delivery, Runner, deployment, environment/role change, paid service or Production operation occurs.

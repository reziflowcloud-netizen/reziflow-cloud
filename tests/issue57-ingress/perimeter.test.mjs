import test from 'node:test'
import assert from 'node:assert/strict'
import { SyntheticPerimeter, syntheticFixtureId } from './synthetic-perimeter.mjs'

globalThis.fetch = () => { throw Error('NETWORK_FORBIDDEN') }
const origins = ['https://current.invalid', 'https://immutable-old.invalid', 'https://preview-old.invalid']
const producers = [
  { id: 'qstash-queue', active: true }, { id: 'qstash-frequent', active: true },
  { id: 'qstash-daily', active: true }, { id: 'github-dispatch', active: true },
  { id: 'foreground-meta', active: true }, { id: 'direct-writer', active: true },
  { id: 'pilot-old', active: false }, { id: 'cleanup', active: false }, { id: 'mcp', active: false },
]
function fixture(coverage = 'closed-artificial-world') {
  return new SyntheticPerimeter({ id: syntheticFixtureId, origins, producers, coverage })
}
function deferred() { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
function ready(p) { const generation = p.stop(); p.acceptSyntheticLossDecision(); return generation }
function selection(generation, artifact = 'synthetic-candidate-a') {
  return { generation, artifact, input: 'synthetic-input-a', healthy: true, atomicCompatible: true }
}

test('fixture rejects real origins and has no production adapter', () => {
  assert.throws(() => new SyntheticPerimeter({ id: syntheticFixtureId, origins: ['https://legalhubcrm.com'], producers }), /SYNTHETIC/)
  assert.throws(() => new SyntheticPerimeter({ id: 'production', origins, producers }), /SYNTHETIC/)
})

test('shared independent boundary denies every method/path/old origin/bypass before callback', async () => {
  const p = fixture(); ready(p)
  let writes = 0
  // Handler deliberately has no maintenance middleware. Extra request fields
  // model SSO sessions, preview bypass, forged forwarding and cron credentials.
  for (const origin of origins) for (const method of ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    for (const path of ['/api/internal/notifications', '/api/meta/oauth/callback', '/api/auth/register', '/api/webhooks/meta/lead-ads', '/api/clients', '/_next/data/old']) {
      const response = await p.invoke({ origin, method, path, bypass: true, authorized: true, forwardedHost: 'current.invalid' }, () => { writes++; return { status: 200 } })
      assert.deepEqual(response, { status: 503, acknowledged: false, retryAfter: 15 })
    }
  }
  assert.equal(writes, 0)
})

test('new-revision-only middleware is bypassed by old immutable backend; inventory unknown refuses', async () => {
  let writes = 0
  const oldBackend = () => { writes++; return { status: 200 } }
  const newRevision = () => ({ status: 503 })
  assert.equal(newRevision().status, 503)
  assert.equal(oldBackend().status, 200)
  assert.equal(writes, 1)
  const p = fixture('alias-bindings-only'); ready(p)
  assert.ok(p.status().reasons.includes('ORIGIN_OR_DIRECT_WRITER_COVERAGE_UNKNOWN'))
  assert.throws(() => p.select(selection(1)), /REFUSED/)
  await assert.rejects(p.invoke({ origin: 'https://unlisted.invalid' }, oldBackend), /UNREGISTERED/)
})

test('close takes effect synchronously while admitted mutation remains unresolved', async () => {
  const p = fixture(), entered = deferred(), release = deferred(); let writes = 0
  const pending = p.invoke({ origin: origins[1] }, async () => { entered.resolve(); await release.promise; writes++; return { status: 200 } })
  await entered.promise
  const generation = ready(p)
  assert.ok(p.status().reasons.includes('ADMITTED_WORK_REMAINS'))
  assert.throws(() => p.select(selection(generation)), /REFUSED/)
  assert.equal((await p.invoke({ origin: origins[0] }, () => { writes++; })).status, 503)
  release.resolve(); await pending
  assert.equal(writes, 1)
  assert.equal(p.status().phase, 'DRAINED_SYNTHETIC_ONLY')
})

test('caller failure and elapsed source lease do not resolve handed-off remote work', async () => {
  const p = fixture(); let remote
  await assert.rejects(p.invoke({ producer: 'foreground-meta' }, async ({ handoff }) => {
    remote = handoff(); throw Error('CALLER_ABORTED_AFTER_REMOTE_COMMIT')
  }), /CALLER_ABORTED/)
  const generation = ready(p)
  assert.equal(p.status().active, 0)
  assert.equal(p.status().unresolvedEffects, 1)
  // There is deliberately no lease/time-based path that can clear this state.
  assert.throws(() => p.select(selection(generation)), /REFUSED/)
  remote.settle()
  assert.equal(p.status().phase, 'DRAINED_SYNTHETIC_ONLY')
  assert.throws(() => remote.settle(), /ALREADY_SETTLED/)
})

test('queue/schedule/manual/direct admission stops; pending retry/checkpoint remains and old OFF stays OFF', async () => {
  const p = fixture(), pending = [{ id: 'synthetic-retry', checkpoint: 'page-2' }]
  const before = structuredClone(pending); const generation = ready(p)
  let delivered = 0
  for (const { id } of producers) assert.equal((await p.invoke({ producer: id }, () => { delivered++ })).status, 503)
  assert.deepEqual(pending, before)
  p.select(selection(generation)); p.resume(selection(generation))
  for (const { id, active } of producers) {
    const response = await p.invoke({ producer: id }, () => { delivered++; return { status: 200 } })
    assert.equal(response.status, active ? 200 : 503)
  }
  assert.equal(delivered, producers.filter(p => p.active).length)
  assert.deepEqual(pending, before)
})

test('paused webhook uses non-success refusal; retry/loss decision is required independently of drain', async () => {
  const p = fixture(); p.stop()
  const response = await p.invoke({ origin: origins[0] }, () => ({ status: 200, disabled: true }))
  assert.equal(response.status, 503); assert.equal(response.acknowledged, false)
  assert.ok(p.status().reasons.includes('UPSTREAM_RETRY_OR_LOSS_DECISION_MISSING'))
  assert.throws(() => p.select(selection(1)), /REFUSED/)
  // Non-success is not a claim that a real provider retries or retains forever.
  p.acceptSyntheticLossDecision(); assert.equal(p.status().phase, 'DRAINED_SYNTHETIC_ONLY')
})

test('resume refuses incompatible old revision, changed input, unhealthy candidate and stale generation', () => {
  const p = fixture(), generation = ready(p)
  for (const change of [{ artifact: 'released-62' }, { healthy: false }, { atomicCompatible: false }, { generation: 0 }]) {
    assert.throws(() => p.select({ ...selection(generation), ...change }), /REFUSED/)
  }
  p.select(selection(generation, 'synthetic-fallback-b'))
  assert.throws(() => p.resume(selection(generation)), /REFUSED/)
  assert.throws(() => p.resume({ ...selection(generation, 'synthetic-fallback-b'), input: 'synthetic-input-b' }), /REFUSED/)
  p.resume(selection(generation, 'synthetic-fallback-b'))
  const second = ready(p)
  assert.throws(() => p.resume(selection(generation, 'synthetic-fallback-b')), /REFUSED/)
  assert.throws(() => p.select(selection(generation)), /REFUSED/)
  p.select(selection(second)); p.resume(selection(second))
})

test('late asynchronous handoff cannot escape the observed callback lifetime', async () => {
  const p = fixture(); let late
  await p.invoke({ origin: origins[0] }, ({ handoff }) => { late = handoff; return { status: 200 } })
  assert.throws(() => late(), /ADMISSION_FINISHED/)
})

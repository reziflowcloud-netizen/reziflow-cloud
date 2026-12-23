import test from 'node:test'
import assert from 'node:assert/strict'
import { runQstashNotificationChunk } from '../../src/lib/notificationQstash.mjs'
import { runWorkerScheduler } from '../../scripts/meta-lead-ads-worker.mjs'
import { SyntheticPerimeter, syntheticFixtureId } from './synthetic-perimeter.mjs'

globalThis.fetch = () => { throw Error('NETWORK_FORBIDDEN') }
const origin = 'https://candidate.invalid'
const secret = 'synthetic-only-not-a-real-secret-8007081222'
const token = 'synthetic-only-not-a-real-token-8007081222'
function fixture() {
  return new SyntheticPerimeter({ id: syntheticFixtureId, origins: [origin],
    producers: [{ id: 'foreground-meta', active: true }], coverage: 'closed-artificial-world' })
}

test('actual QStash orchestrator refuses closed synthetic GET and never ACKs or enqueues', async () => {
  const p = fixture(); p.stop(); let pages = 0, enqueues = 0, writes = 0
  await assert.rejects(runQstashNotificationChunk({ input: {}, messageId: 'synthetic-message', origin,
    secret, token, fetchPage: async () => {
      pages++
      const result = await p.invoke({ origin }, () => { writes++; return { status: 200 } })
      return new Response('', { status: result.status })
    }, enqueue: async () => { enqueues++ },
  }), /incomplete/)
  assert.equal(pages, 1); assert.equal(enqueues, 0); assert.equal(writes, 0)
})

test('actual QStash failed continuation handoff rejects; retry preserves the same checkpoint', async () => {
  const forwarded = [], committedEvents = new Set()
  const config = { input: {}, messageId: 'synthetic-same-message', origin, secret, token,
    fetchPage: async () => {
      committedEvents.add('synthetic-event')
      return Response.json({ evaluated: 1, nextCursor: 'case:', push: { processed: 0, delivered: 0 } })
    } }
  await assert.rejects(runQstashNotificationChunk({ ...config, enqueue: async ({ continuation }) => {
    forwarded.push(continuation); throw Error('SYNTHETIC_HANDOFF_UNKNOWN')
  } }), /HANDOFF_UNKNOWN/)
  const retried = await runQstashNotificationChunk({ ...config, enqueue: async ({ continuation }) => forwarded.push(continuation) })
  assert.equal(retried.complete, false); assert.equal(retried.continuationQueued, true)
  assert.deepEqual(forwarded[0], forwarded[1]); assert.equal(committedEvents.size, 1)
  // The Set is an artificial idempotent sink; it does not prove real DB/provider dedupe.
})

test('actual foreground scheduler signal ends caller while separately tracked remote result remains unknown', async () => {
  const p = fixture(), controller = new AbortController(); let remote, fetches = 0
  const result = await runWorkerScheduler({
    env: { META_LEAD_ADS_SCHEDULER_ENABLED: 'true', META_LEAD_ADS_WORKER_URL: 'https://legalhubcrm.com/api/internal/meta-lead-ads', META_LEAD_ADS_WORKER_SECRET: secret },
    signal: controller.signal, maxTicks: 2, report: () => {},
    sleep: async () => { throw Error('UNEXPECTED_SLEEP') },
    fetchImpl: async (_url, { signal }) => p.invoke({ producer: 'foreground-meta' }, async ({ handoff }) => {
      fetches++; remote = handoff()
      const failed = new Promise((_, reject) => signal.addEventListener('abort', () => reject(Error('SYNTHETIC_CALLER_ABORT')), { once: true }))
      controller.abort(); return failed
    }),
  })
  assert.equal(fetches, 1); assert.equal(result.ticks, 1)
  p.stop(); p.acceptSyntheticLossDecision()
  assert.equal(p.status().active, 0); assert.equal(p.status().unresolvedEffects, 1)
  assert.equal(p.status().phase, 'NO_GO')
  remote.settle(); assert.equal(p.status().phase, 'DRAINED_SYNTHETIC_ONLY')
})

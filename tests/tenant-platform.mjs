import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { randomBytes } from 'node:crypto'
import { assertIdentityEnvironment } from '../serving/identity.mjs'

// Expose the private fingerprint only in this test process.
const url = new URL('../serving/pilot.mjs', import.meta.url).href
const hook = registerHooks({
  load(name, options, next) {
    const mod = next(name, options)
    if (name !== url) return mod
    return { ...mod, source: mod.source.toString() + '\nexport { environment }\n' }
  }
})
const { environment } = await import(url)
hook.deregister()

test('Vercel automation credential has one exact name and participates in the signed environment', () => {
  const prior = process.env
  try {
    process.env = { VERCEL: '1', VERCEL_REGION: 'dub1' }
    const before = environment()
    const name = 'VERCEL_AUTOMATION_BYPASS_SECRET'
    process.env[name] = randomBytes(32).toString('hex')
    assertIdentityEnvironment()
    const present = environment()
    assert.ok(present !== before)
    process.env[name] = randomBytes(32).toString('hex')
    assert.ok(environment() !== present)
    process.env[name + '_OTHER'] = 'test'
    assert.throws(environment)
    assert.throws(assertIdentityEnvironment)
  } finally {
    process.env = prior
  }
})

test('only the signed ChatGPT tenant profile adds the exact shared plugin redirect', async () => {
  const {tenantRedirects}=await import('../serving/tenant-protocol.mjs')
  const signed='https://chatgpt.com/connector/oauth/OLl3lxCaCKXz'
  const shared='https://chatgpt.com/connector_platform_oauth_redirect'
  const chat='legalhub-organizations-chatgpt'
  assert.deepEqual(tenantRedirects(chat,signed),[signed,shared])
  assert.deepEqual(tenantRedirects('legalhub-organizations-claude',signed),[signed])
  for(const other of [shared,signed+'x','https://127.0.0.1/one']){
    assert.deepEqual(tenantRedirects(chat,other),[other])
  }
})

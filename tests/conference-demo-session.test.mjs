import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next/server') return nextResolve('next/server.js', context)
    if (specifier.startsWith('@/')) return nextResolve(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context)
    if (specifier.startsWith('./') && context.parentURL?.endsWith('.ts') && !/\.[cm]?[jt]sx?$/.test(specifier)) {
      return nextResolve(`${specifier}.ts`, context)
    }
    return nextResolve(specifier, context)
  },
})

process.env.JWT_SECRET = 'synthetic-conference-demo-session-test-secret'

const { NextRequest } = await import('next/server')
const { middleware } = await import('../src/middleware.ts')
const { POST: exitDemo } = await import('../src/app/api/conference/demo/exit/route.ts')
const { signToken } = await import('../src/lib/authToken.ts')
const { decodeJwt } = await import('jose')

const demoToken = await signToken({ id: 1, organizationId: 'synthetic-a', sessionMode: 'conference_demo' }, '4h')
const otherDemoToken = await signToken({ id: 2, organizationId: 'synthetic-b', sessionMode: 'conference_demo' }, '4h')
const normalToken = await signToken({ id: 3, organizationId: 'synthetic-a' }, '4h')
const expiredToken = await signToken({ id: 4, organizationId: 'synthetic-a', sessionMode: 'conference_demo' }, -1)

function request(pathname, { method = 'GET', token, origin, headers = {}, body } = {}) {
  return new NextRequest(`https://synthetic.example${pathname}`, {
    method,
    headers: { ...(token ? { cookie: `auth-token=${token}` } : {}), ...(origin ? { origin } : {}), ...headers },
    ...(body ? { body: new URLSearchParams(body) } : {}),
  })
}

test('reading public auth pages never clears a valid demo session', async () => {
  for (const pathname of ['/login', '/register?plan=free']) {
    for (const method of ['GET', 'HEAD']) {
      for (const headers of [{}, { 'Next-Router-Prefetch': '1', Purpose: 'prefetch' }, { RSC: '1' }]) {
        const response = await middleware(request(pathname, { method, token: demoToken, headers }))
        assert.equal(response.status, 200)
        assert.equal(response.cookies.get('auth-token'), undefined, `${method} ${pathname} must not set or delete auth-token`)
        assert.equal((await middleware(request('/tasks', { token: demoToken }))).status, 200)
      }
    }
  }
})

test('public page reads do not change normal, expired or absent auth cookies', async () => {
  for (const token of [normalToken, expiredToken, undefined]) {
    const response = await middleware(request('/login', { token }))
    assert.equal(response.cookies.get('auth-token'), undefined)
    if (token === normalToken) assert.equal(response.headers.get('location'), 'https://synthetic.example/dashboard')
  }
  assert.equal((await middleware(request('/settings', { token: demoToken }))).headers.get('location'), 'https://synthetic.example/dashboard')
  assert.equal((await middleware(request('/api/organizations', { method: 'GET', token: demoToken }))).status, 403)
})

test('demo exit requires a current signed demo cookie and an explicit same-origin POST', async () => {
  for (const [intent, destination] of [['login', '/login'], ['register', '/register?plan=free']]) {
    for (const token of [demoToken, otherDemoToken]) {
      const response = await exitDemo(request('/api/conference/demo/exit', {
        method: 'POST', token, origin: 'https://synthetic.example', body: { intent },
      }))
      assert.equal(response.status, 303)
      assert.equal(response.headers.get('location'), `https://synthetic.example${destination}`)
      assert.equal(response.cookies.get('auth-token')?.value, '')
      assert.equal(response.cookies.get('auth-token')?.expires?.getTime(), 0)
      assert.deepEqual(response.cookies.getAll().map(cookie => cookie.name), ['auth-token'])
      assert.equal(response.headers.get('cache-control'), 'no-store')
    }
  }
  for (const token of [normalToken, expiredToken, undefined]) {
    const response = await exitDemo(request('/api/conference/demo/exit', {
      method: 'POST', token, origin: 'https://synthetic.example', body: { intent: 'login' },
    }))
    assert.equal(response.status, 403)
    assert.equal(response.cookies.get('auth-token'), undefined)
  }
})

test('cross-origin and arbitrary redirect attempts cannot clear the demo cookie', async () => {
  const cases = [
    ['/api/conference/demo/exit', { origin: 'https://attacker.example', body: { intent: 'login' } }, 403],
    ['/api/conference/demo/exit', { body: { intent: 'login' } }, 403],
    ['/api/conference/demo/exit', { origin: 'https://synthetic.example', headers: { 'sec-fetch-site': 'cross-site' }, body: { intent: 'login' } }, 403],
    ['/api/conference/demo/exit?next=https://attacker.example', { origin: 'https://synthetic.example', body: { intent: 'login' } }, 400],
    ['/api/conference/demo/exit', { origin: 'https://synthetic.example', body: { intent: 'https://attacker.example' } }, 400],
    ['/api/conference/demo/exit', { origin: 'https://synthetic.example', body: { intent: 'login', redirect: 'https://attacker.example' } }, 400],
  ]
  for (const [path, options, status] of cases) {
    const response = await exitDemo(request(path, { method: 'POST', token: demoToken, ...options }))
    assert.equal(response.status, status)
    assert.equal(response.cookies.get('auth-token'), undefined)
  }
})

test('page reads preserve signed demo TTL and separate organization sessions', async () => {
  for (const token of [demoToken, otherDemoToken]) {
    const expiration = decodeJwt(token).exp
    const response = await middleware(request('/register?plan=free', { token, headers: { RSC: '1' } }))
    assert.equal(response.cookies.get('auth-token'), undefined)
    assert.equal(decodeJwt(token).exp, expiration)
    assert.equal((await middleware(request('/tasks', { token }))).status, 200)
  }
  assert.notEqual(decodeJwt(demoToken).organizationId, decodeJwt(otherDemoToken).organizationId)
})

test('public demo is read-only even on marketing APIs and refuses payment and connector routes', async () => {
  const origin = 'https://synthetic.example'
  const check = async (path, method, token = demoToken) =>
    (await middleware(request(path, { method, token, origin }))).status
  for (const path of ['/api/cases', '/api/cases/example', '/api/cases/example/checklist',
    '/api/leads', '/api/tasks', '/api/clients/example', '/api/staff-scope',
    '/api/organization-settings', '/api/notifications']) {
    assert.equal(await check(path, 'GET'), 200, path)
    for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
      assert.equal(await check(path, method), 403, method + ' ' + path)
    }
  }
  for (const path of ['/api/cases/example/payments', '/api/cases/example/payments/entry',
    '/api/cases/example/generate-document', '/api/documents/example/file',
    '/api/notifications/test-push', '/api/notifications/subscriptions',
    '/api/leads/example/messages', '/api/meta/oauth/start', '/api/meta-lead-ads/bindings',
    '/api/lead-channel-routes', '/api/mcp-connections', '/bridge?status=1', '/bridge?manage=1',
    '/api/billing/contact', '/api/billing', '/api/unknown']) {
    for (const method of ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE']) {
      assert.equal(await check(path, method), 403, method + ' ' + path)
    }
  }
  for (const path of ['/api/partner/referrals', '/api/contact', '/api/auth/forgot-password',
    '/api/auth/reset-password', '/api/auth/register']) {
    assert.equal(await check(path, 'POST'), 403, path)
    assert.equal(await check(path, 'POST', normalToken), 200, path)
    assert.equal((await middleware(request(path, { method: 'POST', origin }))).status, 200, path)
  }
  for (const path of ['/api/auth/login', '/api/conference/demo/exit', '/api/conference/events']) {
    assert.equal(await check(path, 'POST'), 200, path)
  }
  const shared = await signToken({ id: 8, role: 'employee', sessionMode: 'conference_demo',
    sharedDemo: true, organizationId: 'synthetic-shared' }, '4h')
  for (const path of ['/settings','/settings/statuses','/settings/lead-sources','/settings/services']) {
    assert.equal(await check(path,'GET',shared),200)
    assert.equal(await check(path,'GET'),307)
    assert.equal(await check(path,'POST',shared),307)
  }
  for (const path of ['/settings/ai-connections','/settings/users','/settings/billing','/settings/services/hidden'])
    assert.equal(await check(path,'GET',shared),307)
  for (const path of ['/api/statuses','/api/lead-sources','/api/services'])
    assert.equal(await check(path,'POST',shared),403)
  assert.equal(await check('/api/clients/example', 'PATCH', shared), 200)
  assert.equal(await check('/api/clients/example', 'DELETE', shared), 403)
  assert.equal(await check('/api/cases/example/payments', 'POST', normalToken), 200)
})

test('public demo marketing checks run in the actual matcher while session endpoints stay independent', async () => {
  const { config } = await import('../src/middleware.ts')
  const matcher = new RegExp('^' + config.matcher[0] + '$')
  for (const path of ['/api/auth/register', '/api/auth/reset-password', '/api/auth/forgot-password',
    '/api/partner/referrals', '/api/contact', '/bridge', '/api/cases/example/payments']) {
    assert(matcher.test(path), path)
  }
  for (const path of ['/api/auth/login', '/api/auth/logout', '/api/auth/me']) {
    assert(!matcher.test(path), path)
  }
})

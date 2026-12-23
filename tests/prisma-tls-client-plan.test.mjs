import assert from 'node:assert/strict'
import {test} from 'node:test'
import {spawnSync} from 'node:child_process'
import {preparePrismaTlsPlan} from '../scripts/security/prisma-tls-client-plan.mjs'

const fixture = () => ({
  url: 'postgresql://synthetic.user:p%40ss%3Aword@synthetic.invalid:6543/synthetic?connection_limit=2&pool_timeout=10&application_name=synthetic%20check',
  approved: {host: 'synthetic.invalid', port: 6543, username: 'synthetic.user', database: 'synthetic'},
  mode: 'transaction', caPath: '/var/task/certs/supabase-prod-ca-2021.pem',
})
test('preserves target, encoded credentials, pool settings and unrelated query semantics', () => {
  const x = fixture(), {candidateUrl, redacted} = preparePrismaTlsPlan(x), u = new URL(candidateUrl)
  assert.equal(u.username, new URL(x.url).username); assert.equal(u.password, new URL(x.url).password)
  assert.equal(u.searchParams.get('connection_limit'), '2'); assert.equal(u.searchParams.get('pool_timeout'), '10')
  assert.equal(u.searchParams.get('application_name'), 'synthetic check')
  assert.equal(u.searchParams.get('sslmode'), 'require'); assert.equal(u.searchParams.get('sslaccept'), 'strict')
  assert.equal(u.searchParams.get('sslcert'), x.caPath); assert.equal(u.searchParams.get('pgbouncer'), 'true')
  assert.equal(redacted.readyToDeployOrEnforce, false); assert.equal(redacted.runtimeCaPathAttested, false)
  assert.equal(JSON.stringify(redacted).includes('synthetic.user'), false)
  assert.equal(JSON.stringify(redacted).includes('p%40ss'), false)
})
test('explicit weak options produce a strict proposed diff without installation', () => {
  const x = fixture(); x.url += '&sslmode=prefer&sslaccept=accept_invalid_certs&sslcert=%2Fprivate%2Fold.pem'
  const r = preparePrismaTlsPlan(x).redacted
  assert.equal(r.configurationInstalled, false)
  assert.equal(r.changes.find(c => c.name === 'sslcert').previous, 'existing-private-path')
  assert.ok(!JSON.stringify(r).includes('/private/old.pem'))
})
test('refuses target or mode mismatch without a fallback', () => {
  for (const field of ['host', 'port', 'username', 'database']) {
    const x = fixture(); x.approved[field] = field === 'port' ? 5432 : 'foreign'
    assert.throws(() => preparePrismaTlsPlan(x), /REFUSED/)
  }
  const x = fixture(); x.mode = 'session'; assert.throws(() => preparePrismaTlsPlan(x), /REFUSED/)
})
test('refuses ambiguous, unknown TLS and case-variant options', () => {
  for (const suffix of ['&sslmode=require&sslmode=disable', '&SSLMODE=require', '&sslrootcert=%2Fwrong.pem', '&pgbouncer=unknown']) {
    const x = fixture(); x.url += suffix; assert.throws(() => preparePrismaTlsPlan(x), /REFUSED/)
  }
})
test('session has no transaction-pooler option and refuses inherited pgbouncer=true', () => {
  const x = fixture(); x.url = x.url.replace(':6543/', ':5432/'); x.approved.port = 5432; x.mode = 'session'
  assert.equal(new URL(preparePrismaTlsPlan(x).candidateUrl).searchParams.has('pgbouncer'), false)
  x.url += '&pgbouncer=true'; assert.throws(() => preparePrismaTlsPlan(x), /REFUSED/)
})
test('refuses noncanonical runtime CA paths, line breaks and unreviewed fields', () => {
  for (const caPath of ['certs/ca.pem', '/tmp/ca.pem', '/var/task/certs/../ca.pem', '/var/task/certs/secret.key']) {
    const x = fixture(); x.caPath = caPath; assert.throws(() => preparePrismaTlsPlan(x), /REFUSED/)
  }
  const x = fixture(); x.url += '\n'; assert.throws(() => preparePrismaTlsPlan(x), /REFUSED/)
  const y = fixture(); y.authorize = true; assert.throws(() => preparePrismaTlsPlan(y), /REFUSED/)
})
test('CLI emits only redacted planning data; failure never prints supplied URL or secret', () => {
  const file = 'scripts/security/prisma-tls-client-plan.mjs'
  const ok = spawnSync(process.execPath, [file, '--redacted'], {input: JSON.stringify(fixture()), encoding: 'utf8'})
  assert.equal(ok.status, 0); assert.equal(JSON.parse(ok.stdout).event, 'PRISMA_TLS_OFFLINE_PLAN')
  assert.ok(!ok.stdout.includes('synthetic.invalid') && !ok.stdout.includes('p%40ss'))
  const x = fixture(); x.approved.host = 'foreign'
  const no = spawnSync(process.execPath, [file, '--redacted'], {input: JSON.stringify(x), encoding: 'utf8'})
  assert.equal(no.status, 1); assert.equal(no.stdout, ''); assert.equal(no.stderr.trim(), 'PRISMA_TLS_PLAN_REFUSED')
})

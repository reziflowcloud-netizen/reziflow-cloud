import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, X509Certificate } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { C1_BASE, C1_CA_PATH, C1_CA_SHA256, c1AllowedPath, c1Window, c1Connection,
  c1MetadataSafe, c1RequestAllowed } from '../../src/lib/c1RehearsalPolicy.ts'
const token = 'A'.repeat(43)
const now = Date.now()
const env = () => ({ VERCEL_ENV:'preview', C1_REHEARSAL_SYNTHETIC:'true', C1_REHEARSAL_BASE:C1_BASE,
  C1_REHEARSAL_NOT_BEFORE:new Date(now-1000).toISOString(),
  C1_REHEARSAL_EXPIRES_AT:new Date(now+600000).toISOString(),
  C1_REHEARSAL_TOKEN_SHA256:createHash('sha256').update(token).digest('hex'),
  C1_REHEARSAL_ROLE:'legalhub_c1_abcdefghijkl', C1_REHEARSAL_TARGET_SHA256:'0'.repeat(64),
  DATABASE_URL:`postgresql://legalhub_c1_abcdefghijkl.abcdefghijklmnopqrst:synthetic@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=require&sslaccept=strict&sslcert=${encodeURIComponent(C1_CA_PATH)}&pgbouncer=true` })
test('only bounded preview/synthetic exact-base windows accepted', () => {
  assert.ok(c1Window(env()))
  for (const patch of [{VERCEL_ENV:'production'},{VERCEL_ENV:'development'},
    {C1_REHEARSAL_SYNTHETIC:'false'},{C1_REHEARSAL_BASE:'other'},
    {C1_REHEARSAL_EXPIRES_AT:new Date(now-1).toISOString()},
    {C1_REHEARSAL_EXPIRES_AT:new Date(now+3600001).toISOString()},
    {C1_REHEARSAL_TOKEN_SHA256:''}]) assert.throws(()=>c1Window({...env(),...patch}), /C1_REHEARSAL_REFUSED/)
})
test('request gate refuses missing/wrong tokens and provider/write paths', async()=> {
  assert.equal(await c1RequestAllowed(env(),'/api/auth/login','POST',token),true)
  for(const [path,method,value] of [['/api/auth/login','POST',null],['/api/auth/login','POST','B'.repeat(43)],
    ['/api/internal/notifications','POST',token],['/api/contact','POST',token],
    ['/api/webhooks/meta/lead-ads','GET',token],['/api/leads','PATCH',token],
    ['/api/mcp','GET',token],['/api/billing/checkout','GET',token]])
    assert.equal(await c1RequestAllowed(env(),path,method,value),false)
  assert.equal(c1AllowedPath('/_next/static/../evil','GET'),false)
  assert.equal(await c1RequestAllowed({...env(),VERCEL_ENV:'production'},'/login','GET',token),false)
})
test('owner identities, weak TLS, wrong CA, duplicates and topology refuse',()=> {
  assert.equal(c1Connection(env()).role,env().C1_REHEARSAL_ROLE)
  for(const [from,to] of [['legalhub_c1_abcdefghijkl.','postgres.'],['sslaccept=strict','sslaccept=accept_invalid_certs'],
    ['sslmode=require','sslmode=disable'],['6543','5432'],['postgres?','other?'],
    ['pgbouncer=true','pgbouncer=false'],[encodeURIComponent(C1_CA_PATH),'wrong.pem'],
    ['pgbouncer=true','pgbouncer=true&sslmode=require'],['pgbouncer=true','pgbouncer=true&unreviewed=true']])
    assert.throws(()=>c1Connection({...env(),DATABASE_URL:env().DATABASE_URL.replace(from,to)}),/C1_REHEARSAL_REFUSED/)
})
test('administrative privileges or mismatched technical identity refuse with safe error',()=> {
  const row=()=>({database:'postgres',role:env().C1_REHEARSAL_ROLE,session:env().C1_REHEARSAL_ROLE,
    read_only:'on',backend_tls:false,flags:{super:false,createRole:false,createDb:false,replication:false,bypassRls:false,login:true}})
  const safe=c1MetadataSafe(row(),env().C1_REHEARSAL_ROLE)
  assert.deepEqual(Object.keys(safe).sort(),['administrativeFlagsAbsent','backendTls','identityMatched','readOnly'].sort())
  for(const key of ['super','createRole','createDb','replication','bypassRls']) {
    const r=row();r.flags[key]=true;assert.throws(()=>c1MetadataSafe(r,env().C1_REHEARSAL_ROLE),/^Error: C1_REHEARSAL_REFUSED$/)
  }
  for(const patch of [{session:'other'},{role:'other'},{database:'other'},{read_only:'off'},{backend_tls:null}])
    assert.throws(()=>c1MetadataSafe({...row(),...patch},env().C1_REHEARSAL_ROLE),/C1_REHEARSAL_REFUSED/)
})
test('approved CA exact bytes unchanged; adapter never creates a diagnostic route',()=> {
  const canonical=execFileSync('git',['show',`${C1_BASE}:certs/supabase-prod-ca-2021.pem`])
  assert.equal(createHash('sha256').update(canonical).digest('hex'),C1_CA_SHA256)
  const checkout=readFileSync(new URL('../../certs/supabase-prod-ca-2021.pem',import.meta.url))
  assert.equal(new X509Certificate(checkout).fingerprint256,new X509Certificate(canonical).fingerprint256)
  const middleware=readFileSync(new URL('../../src/middleware.ts',import.meta.url),'utf8')
  assert.match(middleware,/matcher: \['\/:path\*'\]/)
  assert.ok(middleware.indexOf('c1RequestAllowed(process.env')<middleware.indexOf('isPublic ='))
  const helper=readFileSync(new URL('../../src/lib/c1Rehearsal.ts',import.meta.url),'utf8')
  assert.match(helper,/sequence >= 3/)
  assert.match(helper,/sequence === 2\) await prisma\.\$disconnect/)
  assert.match(helper,/SET TRANSACTION READ ONLY/)
  assert.doesNotMatch(helper,/console\.(error|warn)|JSON\.stringify\(rows|console\.log/)
})

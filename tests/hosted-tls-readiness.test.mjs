import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import path from 'node:path'
import {createTlsReadinessProbe} from '../scripts/security/hosted-tls-readiness.mjs'

const token = 'synthetic-only-bearer-aaaaaaaaaaaaaaaaaaaaaaaaaaa'
const hash = createHash('sha256').update(token).digest('hex')
const clock = Date.parse('2026-12-22T16:00:00Z')
function fixture() {
  const root=process.cwd(), u=new URL('postgresql://legalhub_mcp_runtime.aaaaaaaaaaaaaaaaaaaa:synthetic@private.invalid:6543/postgres')
  for (const [k,v] of Object.entries({sslmode:'require',sslaccept:'strict',sslcert:path.resolve(root,'certs/supabase-prod-ca-2021.pem'),pgbouncer:'true',connection_limit:'1',connect_timeout:'5',pool_timeout:'5',socket_timeout:'5'}))u.searchParams.set(k,v)
  return {environment:'preview',notBefore:'2026-12-22T15:59:00Z',expiresAt:'2026-12-22T16:59:00Z',tokenSHA256:hash,
    sourceRevision:'a'.repeat(40),expectedBinding:'b'.repeat(64),runtimeRoot:root,databaseUrl:u.href,
    approvedHost:'private.invalid',approvedUsername:'legalhub_mcp_runtime.aaaaaaaaaaaaaaaaaaaa'}
}
const request = (bearer=token) => new Request('https://synthetic.invalid/probe',{headers:{authorization:'Bearer '+bearer}})
function mock(rowOverrides={}, barrier) {
  const calls={clients:0,queries:0,disconnects:0,statements:[]}
  const makeClient=async()=>{calls.clients++;return {
    $transaction:async fn=>fn({$executeRawUnsafe:async sql=>calls.statements.push(sql),$queryRawUnsafe:async()=>{
      calls.queries++; if(barrier)await barrier
      return [{database:'postgres',role:'legalhub_mcp_runtime',session:'legalhub_mcp_runtime',read_only:'on',tls:true,binding:'b'.repeat(64),...rowOverrides}]
    }}),$disconnect:async()=>{calls.disconnects++}
  }}
  return {calls,makeClient,now:()=>clock}
}
test('import/configuration never activates a route; wrong auth, environment and lifetime do not connect',async()=>{
  for (const change of [{environment:'production'},{expiresAt:'2026-12-22T15:00:00Z'},{expiresAt:'2026-12-23T16:00:00Z'}]){
    const dep=mock(), probe=createTlsReadinessProbe({...fixture(),...change},dep)
    assert.equal((await probe(request())).status,404); assert.equal(dep.calls.clients,0)
  }
  const dep=mock(), probe=createTlsReadinessProbe(fixture(),dep)
  assert.equal((await probe(request('wrong'))).status,401); assert.equal(dep.calls.clients,0)
  assert.equal((await probe(new Request('https://synthetic.invalid/probe?secret=hidden'))).status,405)
})
test('three bounded own-metadata reads prove cold/warm/reconnect only, output excludes credentials and binding',async()=>{
  const dep=mock(), result=await createTlsReadinessProbe(fixture(),dep)(request()), body=await result.text()
  assert.equal(result.status,200); assert.equal(JSON.parse(body).productionAttested,false)
  assert.equal(dep.calls.queries,3); assert.equal(dep.calls.clients,2); assert.equal(dep.calls.disconnects,2)
  assert.equal(dep.calls.statements.filter(s=>s==='SET TRANSACTION READ ONLY').length,3)
  for(const secret of [token,'private.invalid','legalhub_mcp_runtime','b'.repeat(64),'postgresql://'])assert.ok(!body.includes(secret))
})
test('refuses owner/foreign URL, weak TLS and missing CA before connecting',async()=>{
  const variants=[]
  for(const field of ['username','hostname']){const c=fixture(),u=new URL(c.databaseUrl);u[field]='foreign';c.databaseUrl=u.href;variants.push(c)}
  {const c=fixture(),u=new URL(c.databaseUrl);u.searchParams.set('sslaccept','accept_invalid_certs');c.databaseUrl=u.href;variants.push(c)}
  variants.push({...fixture(),runtimeRoot:path.resolve('never-existing-synthetic-directory')})
  for(const c of variants){const dep=mock();assert.equal((await createTlsReadinessProbe(c,dep)(request())).status,503);assert.equal(dep.calls.clients,0)}
})
test('foreign physical binding, backend plaintext, role swap and non-read-only transaction all refuse',async()=>{
  for(const overrides of [{binding:'c'.repeat(64)},{tls:false},{session:'owner'},{role:'owner'},{read_only:'off'}]){
    const dep=mock(overrides), response=await createTlsReadinessProbe(fixture(),dep)(request())
    assert.equal(response.status,503);assert.equal(dep.calls.disconnects,1);assert.deepEqual(await response.json(),{event:'TLS_READINESS_REFUSED',code:'REFUSED'})
  }
})
test('concurrent invocation refuses while the bounded probe is in flight',async()=>{
  let release; const barrier=new Promise(r=>{release=r}),dep=mock({},barrier),probe=createTlsReadinessProbe(fixture(),dep)
  const first=probe(request())
  // First request sets the guard before its first filesystem await.
  assert.equal((await probe(request())).status,429)
  release();assert.equal((await first).status,200)
})
test('driver error text is never returned, only an allowlisted safe code',async()=>{
  const dep=mock();dep.makeClient=async()=>{throw Object.assign(Error('secret connection text '+token),{code:'P1011'})}
  const response=await createTlsReadinessProbe(fixture(),dep)(request())
  assert.deepEqual(await response.json(),{event:'TLS_READINESS_REFUSED',code:'P1011'})
})

import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {randomBytes,createHash} from 'node:crypto'
import {request} from 'playwright'
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client'
import {PrismaClient} from '@prisma/client'
import {signToken} from '../src/lib/authToken.ts'
import {seed} from './fixture.mjs'
import {createReader} from './reader.mjs'
import {CurrentStore,gateway} from './gateway.mjs'
const nonce=()=>randomBytes(32).toString('base64url')
assert(!process.env.VERCEL)
for(const [url,name] of [[process.env.DATABASE_URL,'current_fixture'],[process.env.DETAIL_TEST_URL,'detail_private']]){
  const u=new URL(url)
  assert(u.hostname==='127.0.0.1'&&u.pathname==='/'+name&&u.port!=='5432'&&!u.search)
}
const db=new PrismaClient(),ledger=new PrismaClient({datasourceUrl:process.env.DETAIL_TEST_URL})
const operator=new CurrentStore(ledger,randomBytes(32).toString('base64'),{requireConsent:true})
const {principal:p,other,first,second,cases}=await seed(db)
const allow=async(who,version='current-records-v1')=>operator.configure(who,true,{version,reference:nonce()})
let elapsed=0
const read=createReader(db,()=>Date.now()+elapsed)
assert(!gateway().provider)
process.env.JWT_SECRET=nonce()+nonce()
const worker=fork(new URL('./worker.mjs',import.meta.url),[],{env:{
  SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,TEMP:process.env.TEMP,TMP:process.env.TMP,
  DETAIL_MODE:'isolated-current',DETAIL_RUNTIME_URL:process.env.DETAIL_RUNTIME_URL,JWT_SECRET:process.env.JWT_SECRET},
  stdio:['ignore','ignore','pipe','ipc']})
worker.stderr.on('data',chunk=>{
  const line=String(chunk).match(/(?:[A-Za-z]+Error|P\d{4}|current\/\w+.mjs:\d+)/)?.[0]
  if(line)console.error(line)
})
const sessions=[]
try{
  const [{issuer,clients}]=await Promise.race([once(worker,'message'),once(worker,'exit').then(()=>{throw Error('WORKER_EXIT')})])
  worker.on('message',async({id,actor,cmd})=>{
    try{worker.send({id,value:await read(actor,cmd)})}
    catch(e){worker.send({id,error:['STALE_SELECTION','CRM_DETAIL_NARROW_FILTERS'].includes(e.message)?e.message:'ACCESS_REFUSED'})}
  })
  const resource=issuer+'/mcp'
  const c=await request.newContext({timeout:12000})
  sessions.push(()=>c.dispose())
  const scope='crm.current:read'
  async function connect(who,{client_id,redirect_uris:[redirect_uri]},expect='allow'){
    const state=nonce(),verifier=nonce()
    const params=new URLSearchParams({response_type:'code',client_id,redirect_uri,scope,resource,state,
      code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')})
    const start=await c.get(issuer+'/oauth/authorize?'+params,{maxRedirects:0})
    assert.equal(start.status(),303)
    const consent=new URL(start.headers().location,issuer).href
    assert.equal(new URL(consent).origin,issuer)
    const token=await signToken(who)
    const auth='auth-token='+token
    const cookies=async()=>[auth,...(await c.storageState()).cookies.filter(k=>k.name!=='auth-token'&&new URL(consent).pathname.startsWith(k.path)).map(k=>k.name+'='+k.value)].join('; ')
    const view=await c.get(consent,{headers:{cookie:await cookies()},maxRedirects:0})
    if(expect==='refuse'){assert([401,403].includes(view.status()));return}
    assert.equal(view.status(),200)
    const html=await view.text()
    assert.match(html,/individual records/)
    const csrf=html.match(/name="csrf" value="([^"]+)"/)[1]
    const approval=await c.post(consent,{headers:{origin:issuer,cookie:await cookies()},form:{csrf,decision:expect},maxRedirects:0})
    assert.equal(approval.status(),303)
    const end=await c.get(new URL(approval.headers().location,issuer).href,{maxRedirects:0})
    assert.equal(end.status(),303)
    const callback=new URL(end.headers().location)
    assert.equal(callback.origin+callback.pathname,redirect_uri)
    assert.equal(callback.searchParams.get('state'),state)
    if(expect==='deny'){assert(!callback.searchParams.has('code'));return}
    const res=await c.post(issuer+'/oauth/token',{form:{grant_type:'authorization_code',code:callback.searchParams.get('code'),client_id,redirect_uri,resource,code_verifier:verifier}})
    assert.equal(res.status(),200)
    const result=await res.json()
    assert.equal(result.scope,scope)
    const sdk=new Client({name:'fixture-'+client_id,version:'1'})
    await sdk.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{Authorization:'Bearer '+result.access_token}},
      fetch:(url,init)=>fetch(url,{...init,signal:AbortSignal.timeout(12000)})}))
    sessions.push(()=>sdk.close())
    const tools=(await sdk.listTools()).tools
    assert.deepEqual(tools.map(t=>t.name).sort(),['crm_help','crm_query','crm_records'])
    return async (input,name='crm_query')=>{
      const r=await sdk.callTool({name,arguments:input})
      if(r.isError)throw Error('TOOL_DENIED')
      assert(r.structuredContent)
      assert(!/PRIVATE_SENTINEL|@example|password|auth-token|access_token|sessionVersion/i.test(JSON.stringify(r)))
      return r.structuredContent
    }
  }
  const [a,b]=clients
  await connect(p,a,'refuse')
  await allow(p,'aggregate-v1')
  await connect(p,a,'refuse')
  await allow(p)
  await connect({...p,sharedDemo:true},a,'refuse')
  await connect(p,a,'deny')
  assert.equal((await operator.list(p)).length,0)
  const A=await connect(p,a),B=await connect(p,b)
  await allow(other)
  const foreign=await connect(other,a)
  const query={domain:'cases',groupBy:'employee',balance:'debt'}
  const page=(fn,selection)=>fn({selection,limit:1},'crm_records')
  let selected
  for(const fn of [A,B]){
    const help=await fn({lang:'ru'},'crm_help')
    assert.equal(help.kind,'product_guide')
    assert.equal(help.cards.length,11)
    assert.equal((await fn({lang:'pl',topic:'deadlines'},'crm_help')).cards.length,1)
    const all=await fn({domain:'cases'})
    assert.equal(all.total.count,4)
    assert.equal(all.total.debt,'1100.00')
    assert.equal(all.total.overpayment,'100.00')
    assert.equal(all.total.debtors,2)
    assert(!('records' in all))
    const result=await fn(query)
    assert.equal(result.groups[0].key,'employee:'+second.id)
    assert.equal(result.groups[0].debt,'700.00')
    const leader=await fn({selection:result.selection,group:result.groups[0].key},'crm_records')
    assert.equal(leader.records.length,1)
    assert.equal(leader.records[0].debt,'700.00')
    assert(leader.records[0].url.endsWith('/'+cases[2].id))
    const one=await page(fn,result.selection),two=await page(fn,one.next)
    assert.equal(one.records.length,1)
    assert.equal(two.next,null)
    assert.notEqual(one.records[0].url,two.records[0].url)
    assert.deepEqual(one.filters,result.filters)
    assert.equal((await fn({...query,staff:result.groups[0].key})).total.count,1)
    const converted=await fn({domain:'leads',lang:'ua',converted:true,groupBy:'source'})
    assert.deepEqual(converted.groups.map(x=>x.key).sort(),['facebook_lead_ads','instagram_lead_ads','meta_lead_ads_unknown'])
    const receipts=await fn({domain:'cases',lang:'pl',month:'2026-11',date:'payment'})
    assert.equal(receipts.total.receipts,'700.00')
    assert.equal(receipts.timezone,'Europe/Warsaw')
    assert.equal(receipts.currency,'PLN')
    const empty=await fn({domain:'cases',date:'created',month:'1999-01'})
    assert.equal(empty.state,'no_matching_records')
    assert.equal(empty.selection,null)
    assert.equal((await fn({domain:'cases',date:'contract'})).state,'date_unavailable')
    assert.equal((await fn({domain:'cases',staff:'unassigned'})).total.count,1)
    assert((await fn({domain:'tasks',taskState:'overdue'})).total.overdue>0)
    if(fn===A)selected=result.selection
  }
  console.log('CURRENT_BOTH_CLIENTS_PASS')
  await assert.rejects(()=>A({selection:selected,group:'employee:99999999'},'crm_records'))
  await assert.rejects(()=>page(B,selected))
  await assert.rejects(()=>page(foreign,selected))
  await assert.rejects(()=>A({...query,organizationId:other.organizationId}))
  await assert.rejects(()=>A({...query,sql:'SELECT 1'}))
  await db.case.update({where:{id:cases[0].id},data:{totalPaid:650}})
  await assert.rejects(()=>page(A,selected))
  for(const fn of [A,B])assert.equal((await fn(query)).total.debt,'1050.00')
  const expiring=(await A(query)).selection
  elapsed+=181000
  await assert.rejects(()=>page(A,expiring))
  const live=(await A(query)).selection
  const user=data=>db.user.update({where:{id:p.id},data})
  await user({role:'employee'})
  await assert.rejects(()=>page(A,live))
  await db.employee.update({where:{id:first.id},data:{userId:null}})
  await user({role:'admin',organizationId:other.organizationId})
  await assert.rejects(()=>page(A,live))
  await user({organizationId:p.organizationId})
  await db.employee.update({where:{id:first.id},data:{userId:p.id}})
  await page(A,live)
  const grant=(await operator.list(p)).find(r=>r.client===a.client_id)
  await operator.revoke(p,grant.id)
  await assert.rejects(()=>A({topic:'setup'},'crm_help'))
  await assert.rejects(()=>page(A,live))
  await B(query)
  await operator.configure(p,false)
  await assert.rejects(()=>B(query))
  await foreign(query)
  const counts=await ledger.$queryRaw`SELECT count(distinct connection)::int AS n FROM mcp_private."Journal" WHERE outcome='allowed' AND tool='crm_records'`
  assert.equal(counts[0].n,2)
  console.log('CURRENT_REVOCATION_AND_REFRESH_PASS')
}finally{
  await Promise.allSettled(sessions.map(f=>f()))
  worker.kill()
  await Promise.all([db.$disconnect(),ledger.$disconnect()])
}

import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {randomBytes,randomUUID,createHash,generateKeyPairSync} from 'node:crypto'
import {request} from 'playwright'
import bcrypt from 'bcryptjs'
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client'
import {createMcpApp} from '../src/lib/mcp/server.mjs'
import {McpPrivateStore} from '../src/lib/mcp/privateStore.mjs'
import {createAnalyticsService} from '../src/lib/analytics/service.ts'
import {PostgresAnalyticsReleaseStore} from '../src/lib/analytics/releaseStore.ts'
import {syntheticAuthority} from '../scripts/security/pilot-authority.mjs'
import {syntheticPilot,digest,nonce,seal} from '../scripts/security/pilot-decision.mjs'

export async function pilotFlow(db,ledger,runtime,admin,foreign,password,pass){
 const {id,organizationId,sessionVersion}=admin,actor={id,organizationId,sessionVersion}
 const consent=nonce(),pin={id,organizationId}
 const store=new McpPrivateStore(runtime,randomBytes(32).toString('base64'),{requireConsent:true,
   consentPins:new Map([[organizationId,{consentActorId:id,consentReference:consent}]])})
 const approval={version:'aggregate-v1',reference:consent}
 const browsers=[],server=createServer()
 try{
  // Fixture-only publication before constructing the pilot. Only the projection crosses.
  await db.lead.updateMany({where:{organizationId},data:{createdAt:new Date('2026-11-10Z')}})
  const service=createAnalyticsService(db,new PostgresAnalyticsReleaseStore(ledger),()=>new Date('2026-12-14T12:00Z'))
  const bundle=await service.query(actor,{month:'2026-11',metric:'summary'})
  assert.equal(bundle.metrics.leads_created.value,5)
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const issuer='http://127.0.0.1:'+server.address().port,resource=issuer+'/mcp',callback='http://127.0.0.1:19091/callback'
  const clients=['synthetic-chatgpt','synthetic-claude'].map(client_id=>({client_id,redirect_uris:[callback],response_types:['code'],grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'}))
  const config={enabled:true,pin,issuer,consent,release:digest(['synthetic',organizationId,bundle]),clients:clients.map(c=>c.client_id)}
  const crmKeys=generateKeyPairSync('ed25519'),pilotKeys=generateKeyPairSync('ed25519')
  const verifyLogin=async proof=>{
    const row=await db.user.findUnique({where:{email:proof.email},select:{id:true,organizationId:true,sessionVersion:true,password:true}})
    if(!row||!await bcrypt.compare(proof.password,row.password))return null
    return {id:row.id,organizationId:row.organizationId,sessionVersion:row.sessionVersion}
  }
  assert.ok(!process.env.ANALYTICS_QA_URL&&!process.env.JWT_SECRET&&!process.env.DIRECT_URL)
  assert.equal(process.env.DATABASE_URL,'postgresql://synthetic@127.0.0.1:1/never_connect')
  const authority=syntheticAuthority(config,db,verifyLogin,crmKeys.privateKey,pilotKeys.publicKey)
  const proof={email:admin.email,password}
  await assert.rejects(authority.login({...proof,password:nonce()},nonce(),clients[0].client_id))
  await assert.rejects(authority.login({...proof,email:foreign.email},nonce(),clients[0].client_id))
  let mode='normal',last,previousRequest
  const send=async wire=>{
    if(mode==='down')throw Error('offline')
    if(mode==='replay')return last
    previousRequest=wire
    const reply=await authority.decide(wire)
    for(const frame of [wire,reply]){
      const keys=Object.keys(JSON.parse(JSON.parse(frame)[0])).sort()
      assert.deepEqual(keys,frame===wire?['binding','client','handle','nonce','phase','scope','time','version']:['challenge','time','version'])
      for(const secret of [password,admin.email,admin.password,organizationId,'auth-token','postgresql:','Bearer ','fullName'])assert.ok(!frame.includes(secret))
    }
    last=reply
    if(mode==='expired'){
      const body=JSON.parse(JSON.parse(reply)[0])
      return seal({...body,time:Date.now()-60000},crmKeys.privateKey)
    }
    return reply
  }
  const make=(c,b)=>syntheticPilot(c,send,pilotKeys.privateKey,crmKeys.publicKey,b)
  assert.throws(()=>make({...config,enabled:undefined},bundle))
  assert.throws(()=>make(config,{...bundle,month:'2026-10'}))
  const analytics=make(config,bundle)
  const uid=nonce(),customer=clients[0].client_id
  for(const flag of [{sessionMode:'conference_demo'},{sharedDemo:true}]){
    const demo=syntheticAuthority(config,db,async()=>({...actor,...flag}),crmKeys.privateKey,pilotKeys.publicKey)
    await assert.rejects(demo.login(proof,uid,customer))
  }
  const once=await authority.login(proof,uid,customer)
  assert.deepEqual(await analytics.login(once,uid,customer,false),actor)
  await assert.rejects(analytics.login(once,uid,customer,false))
  for(const [interaction,c,post] of [[nonce(),customer,false],[uid,clients[1].client_id,false],[uid,customer,true]]){
    const ticket=await authority.login(proof,uid,customer)
    await assert.rejects(analytics.login(ticket,interaction,c,post))
  }
  await assert.rejects(authority.decide('unsigned'))
  await assert.rejects(analytics.login(undefined,uid,customer,false))
  pass('pilot-one-use-ticket-demo-interaction-client-phase')
  const key=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'})
  Object.assign(key,{kid:randomUUID(),alg:'RS256',use:'sig'})
  const options={enabled:true,issuer,syntheticHttp:true,clients,cookieKeys:[nonce()],jwks:{keys:[key]},store,analytics,syntheticPilot:analytics}
  assert.throws(()=>createMcpApp({...options,syntheticHttp:false}))
  assert.throws(()=>createMcpApp({...options,syntheticPilot:undefined}))
  assert.equal(createMcpApp({...options,enabled:undefined}).provider,undefined)
  const {app,provider}=createMcpApp(options)
  server.on('request',app)
  const context=await request.newContext();browsers.push(context)
  pass('pilot-login-pin-off-and-projection')

  async function authorize(owner,client='synthetic-chatgpt',{decision='allow',challengeOverride,csrfOverride,resourceOverride=resource,exchange=true}={}){
    const ctx=await request.newContext(),verifier=randomBytes(32).toString('base64url'),challenge=challengeOverride||createHash('sha256').update(verifier).digest('base64url'),state=randomUUID()
    browsers.push(ctx)
    const params=new URLSearchParams({response_type:'code',client_id:client,redirect_uri:callback,scope:'analytics:read offline_access',resource:resourceOverride,code_challenge:challenge,code_challenge_method:'S256',state})
    let response=await ctx.get(issuer+'/oauth/authorize?'+params,{maxRedirects:0})
    assert.equal(response.status(),303)
    const consent=new URL(response.headers().location,issuer).href
    const uid=new URL(consent).pathname.split('/').pop()
    const ticket=await authority.login(proof,uid,client)
    response=await ctx.get(consent,{headers:{'x-pilot-ticket':ticket}})
    if(!owner)return {response}
    assert.equal(response.status(),200)
    const page=await response.text(),csrf=csrfOverride||page.match(/name="csrf" value="([^"]+)"/)[1]
    assert.match(page,/SYNTHETIC ONLY/)
    response=await ctx.post(consent,{headers:{origin:issuer,'x-pilot-ticket':await authority.login(proof,uid,client,true)},form:{csrf,decision},maxRedirects:0})
    if(csrfOverride)return {response}
    assert.equal(response.status(),303)
    response=await ctx.get(new URL(response.headers().location,issuer).href,{maxRedirects:0})
    assert.equal(response.status(),303)
    const result=new URL(response.headers().location);assert.equal(result.searchParams.get('state'),state);assert.equal(result.searchParams.get('iss'),issuer)
    if(decision==='deny'){assert.equal(result.searchParams.get('error'),'access_denied');return {result}}
    const code=result.searchParams.get('code');assert.ok(code)
    const form={grant_type:'authorization_code',code,code_verifier:verifier,redirect_uri:callback,client_id:client,resource}
    if(!exchange)return {form,ctx}
    response=await ctx.post(issuer+'/oauth/token',{form})
    assert.equal(response.status(),200)
    const tokens=await response.json();assert.ok(tokens.access_token);assert.ok(tokens.refresh_token)
    return {tokens,form,ctx}
  }
  async function call(token,name='analytics_summary',args={month:'2026-11',metric:'summary'}){
    const client=new Client({name:'LegalHub synthetic QA',version:'1'})
    const transport=new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{Authorization:'Bearer '+token}}})
    try{await client.connect(transport);return await client.callTool({name,arguments:args})}finally{await client.close()}
  }
  assert.equal((await authorize(null)).response.status(),403)
  await store.configure(actor,true,approval)
  const client=clients[0].client_id
  assert.equal((await authorize(actor,client,{csrfOverride:'wrong'})).response.status(),403)
  const pending=await authorize(actor,client,{exchange:false})
  const exchange=form=>context.post(issuer+'/oauth/token',{form})
  assert.equal((await exchange({...pending.form,code_verifier:nonce()})).status(),400)
  const reused=await authorize(actor)
  assert.equal((await exchange(reused.form)).status(),400)
  const first=await authorize(actor)
  const refresh=(tokens,c=client)=>exchange({client_id:c,grant_type:'refresh_token',refresh_token:tokens.refresh_token,resource})
  const good=await refresh(first.tokens)
  assert.equal(good.status(),200)
  const valid=await good.json()
  for(const name of ['analytics_catalog','analytics_summary']){
    const result=await call(valid.access_token,name,name==='analytics_catalog'?{}:undefined)
    assert.match(result.structuredContent.dataSource,/SYNTHETIC ONLY/)
    if(name==='analytics_summary')assert.equal(result.structuredContent.metrics.leads_created.value,5)
  }
  await assert.rejects(authority.decide(previousRequest))
  const other=await authorize(actor,clients[1].client_id)
  assert.equal((await refresh(other.tokens,client)).status(),400)
  assert.equal((await call(other.tokens.access_token)).structuredContent.metrics.leads_created.value,5)
  pass('pilot-consent-csrf-pkce-exchange-refresh-both-tools')
  const denied=async tokens=>{
    const res=await context.post(resource,{headers:{authorization:'Bearer '+tokens.access_token},data:{jsonrpc:'2.0',method:'initialize',id:1}})
    assert.equal(res.status(),401)
    assert.equal((await refresh(tokens)).status(),400)
  }
  const user=data=>db.user.update({where:{id},data})
  const org=status=>db.organization.update({where:{id:organizationId},data:{status}})
  for(const [name,on,off] of [
    ['demotion',()=>user({role:'employee'}),()=>user({role:'admin'})],
    ['restriction',()=>user({restrictedAccess:true}),()=>user({restrictedAccess:false})],
    ['tenant',()=>org('inactive'),()=>org('active')],
    ['version',()=>user({sessionVersion:sessionVersion+1}),()=>user({sessionVersion})],
    ['shared-demo',()=>{process.env.SHARED_DEMO_BINDING=organizationId+':'+id},()=>{delete process.env.SHARED_DEMO_BINDING}],
    ['changed-consent',()=>store.configure(actor,true,{...approval,reference:nonce()}),()=>store.configure(actor,true,approval)],
    ['replay',()=>{mode='replay'},()=>{mode='normal'}],
    ['expired',()=>{mode='expired'},()=>{mode='normal'}],
    ['unavailable',()=>{mode='down'},()=>{mode='normal'}],
    ['disabled',()=>store.configure(actor,false),()=>store.configure(actor,true,approval)]
  ]){
    const {tokens}=await authorize(actor)
    await on()
    try{await denied(tokens)}finally{await off()}
    pass('pilot-denied-'+name)
  }
  const before=await authorize(actor,client,{exchange:false})
  await user({restrictedAccess:true})
  assert.equal((await exchange(before.form)).status(),400)
  await user({restrictedAccess:false})
  const revoked=await authorize(actor)
  const access=await provider.AccessToken.find(revoked.tokens.access_token)
  const row=await store.connection(access.accountId)
  await assert.rejects(analytics.grant(row,clients[1].client_id))
  await assert.rejects(analytics.grant({...row,actor:foreign.id},client))
  await assert.rejects(analytics.grant({...row,organization:foreign.organizationId},client))
  // Let revocation commit after the initial bearer check but before tool admission.
  const locked=store.locked.bind(store)
  let raced=false
  store.locked=async(org,run)=>{
    store.locked=locked
    await store.revoke(actor,row.id)
    raced=true
    return locked(org,run)
  }
  const lost=await call(revoked.tokens.access_token)
  assert.ok(raced && lost.isError && !lost.structuredContent)
  pass('pilot-revoke-during-tool-admission')
  await denied(revoked.tokens)
  pass('pilot-exchange-and-client-grant-revocation')
  const logs=await ledger.$queryRaw`SELECT tool, outcome FROM mcp_private."Journal" WHERE outcome='allowed'`
  assert.deepEqual(logs.map(x=>x.tool).sort(),['analytics_catalog','analytics_summary','analytics_summary'])
  pass('pilot-journal-no-release-on-revocation')
 }finally{
  await Promise.allSettled(browsers.map(b=>b.dispose()))
  server.closeAllConnections()
  if(server.listening)await new Promise(resolve=>server.close(resolve))
 }
}

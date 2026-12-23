import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import { randomBytes,randomUUID,createHash,generateKeyPairSync } from 'node:crypto'
import { request,chromium } from 'playwright'
import { PrismaClient } from '@prisma/client'
import { Client,StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { createMcpApp } from '../src/lib/mcp/server.mjs'
import { McpPrivateStore } from '../src/lib/mcp/privateStore.mjs'
import { createAnalyticsService } from '../src/lib/analytics/service.ts'
import { PostgresAnalyticsReleaseStore } from '../src/lib/analytics/releaseStore.ts'
import { signToken } from '../src/lib/authToken.ts'
import { mcpConsentReturn } from '../src/lib/mcpConsentReturn.ts'

const target=new URL(process.env.ANALYTICS_QA_URL||'about:blank'),privateTarget=new URL(process.env.ANALYTICS_LEDGER_QA_URL||'about:blank')
for(const url of [target,privateTarget]){assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port&&url.port!=='5432');assert.equal(url.search+url.hash,'')}
assert.equal(target.pathname,'/analytics_qa');assert.equal(privateTarget.pathname,'/analytics_release_qa')
for(const [name,value] of Object.entries({connection_limit:'8',connect_timeout:'3',pool_timeout:'1',socket_timeout:'3',options:'-c statement_timeout=3000 -c lock_timeout=500'}))privateTarget.searchParams.set(name,value)
const db=new PrismaClient({datasourceUrl:target.href}),ledger=new PrismaClient({datasourceUrl:privateTarget.href}),store=new McpPrivateStore(ledger,randomBytes(32).toString('base64'))
process.env.JWT_SECRET=randomBytes(48).toString('base64url')
let server;const browsers=[];test.after(async()=>{for(const context of browsers)await context.dispose();await new Promise(resolve=>server?.close(resolve));await db.$disconnect();await ledger.$disconnect()})

test('OAuth + Streamable HTTP end-to-end on two synthetic organizations',async t=>{
  const owners=[]
  for(const n of [10,5]){
    const org=await db.organization.create({data:{name:'MCP SYNTHETIC ONLY',slug:'mcp-'+randomUUID()}})
    const user=await db.user.create({data:{organizationId:org.id,role:'owner',name:'SECRET_PERSON',email:randomUUID()+'@example.test',password:'no-login'}})
    await db.lead.createMany({data:Array.from({length:n},()=>({organizationId:org.id,fullName:'SECRET_PERSON',createdAt:new Date('2026-11-10Z'),source:'manual',status:'Новый'}))})
    owners.push({id:user.id,organizationId:org.id,sessionVersion:0})
  }
  const analytics=createAnalyticsService(db,new PostgresAnalyticsReleaseStore(ledger),()=>new Date('2026-12-14T12:00Z'))
  await new PostgresAnalyticsReleaseStore(ledger).assertSeparateFrom(db)
  server=createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const issuer='http://127.0.0.1:'+server.address().port,resource=issuer+'/mcp',callback='http://127.0.0.1:19091/callback'
  const key=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'});Object.assign(key,{kid:randomUUID(),alg:'RS256',use:'sig'})
  const clients=['synthetic-chatgpt','synthetic-claude'].map(client_id=>({client_id,redirect_uris:[callback],response_types:['code'],grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'}))
  const {app,provider}=createMcpApp({enabled:true,issuer,syntheticHttp:true,clients,cookieKeys:[randomBytes(48).toString('base64url')],jwks:{keys:[key]},store,analytics})
  server.on('request',app)
  const context=await request.newContext();browsers.push(context)
  async function browser(owner){const ctx=await request.newContext({storageState:{cookies:[{name:'auth-token',value:await signToken(owner),domain:'127.0.0.1',path:'/',httpOnly:true,secure:false,sameSite:'Lax',expires:-1}],origins:[]}});browsers.push(ctx);return ctx}
  async function authorize(owner,client='synthetic-chatgpt',{decision='allow',challengeOverride,csrfOverride,resourceOverride=resource,exchange=true}={}){
    const ctx=await browser(owner),verifier=randomBytes(32).toString('base64url'),challenge=challengeOverride||createHash('sha256').update(verifier).digest('base64url'),state=randomUUID()
    const params=new URLSearchParams({response_type:'code',client_id:client,redirect_uri:callback,scope:'analytics:read offline_access',resource:resourceOverride,code_challenge:challenge,code_challenge_method:'S256',state})
    let response=await ctx.get(issuer+'/oauth/authorize?'+params,{maxRedirects:0})
    assert.equal(response.status(),303,await response.text())
    const consent=new URL(response.headers().location,issuer).href
    response=await ctx.get(consent)
    assert.equal(response.status(),200,await response.text())
    const page=await response.text(),csrf=csrfOverride||page.match(/name="csrf" value="([^"]+)"/)[1]
    assert.match(page,/Read frozen privacy-protected/)
    response=await ctx.post(consent,{headers:{origin:issuer},form:{csrf,decision},maxRedirects:0})
    if(csrfOverride)return {response}
    assert.equal(response.status(),303,await response.text())
    response=await ctx.get(new URL(response.headers().location,issuer).href,{maxRedirects:0})
    assert.equal(response.status(),303,await response.text())
    const result=new URL(response.headers().location);assert.equal(result.searchParams.get('state'),state);assert.equal(result.searchParams.get('iss'),issuer)
    if(decision==='deny'){assert.equal(result.searchParams.get('error'),'access_denied');return {result}}
    const code=result.searchParams.get('code');assert.ok(code)
    const form={grant_type:'authorization_code',code,code_verifier:verifier,redirect_uri:callback,client_id:client,resource}
    if(!exchange)return {form,ctx}
    response=await ctx.post(issuer+'/oauth/token',{form})
    assert.equal(response.status(),200,await response.text())
    const tokens=await response.json();assert.ok(tokens.access_token);assert.ok(tokens.refresh_token)
    return {tokens,form,ctx}
  }
  async function call(token,name='analytics_summary',args={month:'2026-11',metric:'summary'}){
    const client=new Client({name:'LegalHub synthetic QA',version:'1'})
    const transport=new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{Authorization:'Bearer '+token}}})
    try{await client.connect(transport);return await client.callTool({name,arguments:args})}finally{await client.close()}
  }
  const unauth=await context.post(resource,{data:{jsonrpc:'2.0',id:1,method:'initialize'}})
  assert.equal(unauth.status(),401);assert.match(unauth.headers()['www-authenticate'],/resource_metadata=/)
  const metadata=await (await context.get(issuer+'/.well-known/oauth-protected-resource')).json();assert.deepEqual(metadata.authorization_servers,[issuer]);assert.equal(metadata.resource,resource)
  const discovery=await (await context.get(issuer+'/.well-known/openid-configuration')).json();assert.deepEqual(discovery.code_challenge_methods_supported,['S256']);assert.equal(discovery.authorization_response_iss_parameter_supported,true)
  for(const path of ['https://evil.example','//evil.example','/consent/../dashboard','/consent/'+'a'.repeat(43)+'?next=evil','/notifications/open/a'])assert.equal(mcpConsentReturn(path),null)
  assert.equal(mcpConsentReturn('/consent/'+'a'.repeat(43)),'/consent/'+'a'.repeat(43))
  for(const owner of owners){assert.equal(await store.enabled(owner.organizationId),false);await store.configure(owner,true)}
  const first=await authorize(owners[0]),second=await authorize(owners[1],'synthetic-claude')
  assert.equal((await call(first.tokens.access_token)).structuredContent.metrics.leads_created.value,10)
  assert.equal((await call(second.tokens.access_token)).structuredContent.metrics.leads_created.value,5)
  assert.equal((await call(first.tokens.access_token,'analytics_catalog',{})).structuredContent.metrics.length,13)
  await t.test('native browser consent Origin, exact callback CSP and repeated account-switch flow',async()=>{
    let callbackResult
    const callbackServer=createServer((req,res)=>{const u=new URL(req.url,callback);callbackResult={code:u.searchParams.get('code'),state:u.searchParams.get('state'),issuer:u.searchParams.get('iss')};res.setHeader('Content-Type','text/html');res.end('<h1>Synthetic callback reached</h1>')})
    await new Promise(resolve=>callbackServer.listen(19091,'127.0.0.1',resolve))
    const browser=await chromium.launch({headless:true}),browserContext=await browser.newContext(),page=await browserContext.newPage(),origins=[]
    await browserContext.addCookies([{name:'auth-token',value:await signToken(owners[0]),domain:'127.0.0.1',path:'/',httpOnly:true,secure:false,sameSite:'Lax'}])
    page.on('request',req=>{if(req.method()==='POST'&&new URL(req.url()).pathname.startsWith('/consent/'))origins.push(req.headers().origin)})
    try{
      const liveTokens=[]
      for(let attempt=0;attempt<3;attempt++){
        const owner=owners[attempt===1?1:0],clientId=attempt===1?'synthetic-claude':'synthetic-chatgpt'
        await browserContext.addCookies([{name:'auth-token',value:await signToken(owner),domain:'127.0.0.1',path:'/',httpOnly:true,secure:false,sameSite:'Lax'}])
        callbackResult=undefined
        const verifier=randomBytes(32).toString('base64url'),state=randomUUID()
        const auth=new URLSearchParams({response_type:'code',client_id:clientId,redirect_uri:callback,scope:'openid analytics:read offline_access',resource,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',state})
        const navigation=await page.goto(issuer+'/oauth/authorize?'+auth)
        assert.equal(navigation.headers()['referrer-policy'],'same-origin')
        assert.ok(navigation.headers()['content-security-policy'].includes(new URL(callback).origin))
        assert.ok(!navigation.headers()['content-security-policy'].includes('unsafe-inline'))
        assert.ok((await page.locator('body').innerText()).includes('Requested background access'))
        await page.getByRole('button',{name:'Allow analytics access',exact:true}).click()
        await page.getByRole('heading',{name:'Synthetic callback reached',exact:true}).waitFor()
        assert.ok(callbackResult?.code);assert.equal(callbackResult.state,state);assert.equal(callbackResult.issuer,issuer)
        const exchanged=await context.post(issuer+'/oauth/token',{form:{grant_type:'authorization_code',code:callbackResult.code,code_verifier:verifier,redirect_uri:callback,client_id:clientId,resource}})
        assert.equal(exchanged.status(),200)
        const tokens=await exchanged.json();assert.ok(tokens.refresh_token);liveTokens.push({token:tokens.access_token,expected:attempt===1?5:10})
        // A -> B -> A in ONE actual browser must preserve explicit independent
        // grants. No expired-session bypass: live role/revoke checks still apply.
        for(const record of liveTokens)assert.equal((await call(record.token)).structuredContent.metrics.leads_created.value,record.expected)
      }
      assert.deepEqual(origins,[issuer,issuer,issuer])
      assert.equal((await context.post(issuer+'/consent/untrusted',{headers:{Origin:'null'},form:{csrf:'forged',decision:'allow'}})).status(),403)
    }finally{await browser.close();await new Promise(resolve=>callbackServer.close(resolve))}
  })
  await t.test('strict tools, forged tenant inputs, origin and client/code/PKCE binding',async()=>{
    const bad=await call(first.tokens.access_token,'analytics_summary',{month:'2026-11',organizationId:owners[1].organizationId});assert.equal(bad.isError,true)
    const wrongOrigin=await context.post(resource,{headers:{Origin:'https://evil.example',Authorization:'Bearer '+first.tokens.access_token},data:{}});assert.equal(wrongOrigin.status(),403)
    const replay=await context.post(issuer+'/oauth/token',{form:first.form});assert.equal(replay.status(),400)
    const wrongClient=await context.post(issuer+'/oauth/token',{form:{...second.form,client_id:'synthetic-chatgpt'}});assert.equal(wrongClient.status(),400)
    for(const override of [{client_id:'synthetic-claude'},{code_verifier:randomBytes(32).toString('base64url')},{resource:'https://foreign.example/mcp'},{resource:''}]){
      const code=await authorize(owners[0],'synthetic-chatgpt',{exchange:false})
      const rejected=await context.post(issuer+'/oauth/token',{form:{...code.form,...override}});assert.equal(rejected.status(),400,'Reject override: '+Object.keys(override).join(','))
    }
    const badParams=new URLSearchParams({response_type:'code',client_id:'synthetic-chatgpt',redirect_uri:'https://evil.example/callback',scope:'analytics:read',resource,code_challenge:'a'.repeat(43),code_challenge_method:'S256'})
    assert.equal((await context.get(issuer+'/oauth/authorize?'+badParams,{maxRedirects:0})).status(),400)
    const forged=await authorize(owners[0],'synthetic-chatgpt',{csrfOverride:'wrong'});assert.equal(forged.response.status(),403)
    await authorize(owners[0],'synthetic-chatgpt',{decision:'deny'})
  })
  await t.test('shared demo cookies and existing bearer grants are denied despite database admin authority',async()=>{
    const prior=process.env.SHARED_DEMO_BINDING
    try{
      // The public demo deliberately retains its real DB actor/records, while
      // normal CRM JWTs downgrade that actor. Neither permits Analytics consent.
      process.env.SHARED_DEMO_BINDING=owners[0].organizationId+':'+owners[0].id
      const marked=await browser({...owners[0],role:'employee',sharedDemo:true,sessionMode:'conference_demo'})
      const params=new URLSearchParams({response_type:'code',client_id:'synthetic-chatgpt',redirect_uri:callback,scope:'analytics:read offline_access',resource,code_challenge:'a'.repeat(43),code_challenge_method:'S256',state:randomUUID()})
      const pending=await marked.get(issuer+'/oauth/authorize?'+params,{maxRedirects:0})
      assert.equal(pending.status(),303)
      const rejected=await marked.get(new URL(pending.headers().location,issuer).href,{maxRedirects:0})
      assert.equal(rejected.status(),403)
      await assert.rejects(call(first.tokens.access_token))
      const refresh=await context.post(issuer+'/oauth/token',{form:{grant_type:'refresh_token',refresh_token:first.tokens.refresh_token,client_id:'synthetic-chatgpt',resource}})
      assert.notEqual(refresh.status(),200)
    }finally{if(prior===undefined)delete process.env.SHARED_DEMO_BINDING;else process.env.SHARED_DEMO_BINDING=prior}
  })
  await t.test('live role, session and organization status; expired and foreign tokens',async()=>{
    for(const data of [{role:'employee'},{sessionVersion:1}]){
      await db.user.update({where:{id:owners[0].id},data});await assert.rejects(call(first.tokens.access_token));await db.user.update({where:{id:owners[0].id},data:{role:'owner',sessionVersion:0}})
    }
    await db.organization.update({where:{id:owners[0].organizationId},data:{status:'suspended'}});await assert.rejects(call(first.tokens.access_token));await db.organization.update({where:{id:owners[0].organizationId},data:{status:'active'}})
    await assert.rejects(call(randomBytes(32).toString('base64url')))
    const expired=await authorize(owners[0]);const record=await provider.AccessToken.find(expired.tokens.access_token)
    await ledger.$executeRaw`UPDATE mcp_private."Artifact" SET expires=statement_timestamp()-interval '1 second' WHERE model='AccessToken' AND key=${createHash('sha256').update(record.jti).digest('hex')}`
    await assert.rejects(call(expired.tokens.access_token))
    const foreignAudience=await authorize(owners[0]),foreignRecord=await provider.AccessToken.find(foreignAudience.tokens.access_token)
    const adapter=new (store.adapter())('AccessToken'),payload=await adapter.find(foreignRecord.jti)
    payload.aud='https://foreign.example/mcp';await adapter.upsert(foreignRecord.jti,payload,300)
    await assert.rejects(call(foreignAudience.tokens.access_token))
  })
  await t.test('refresh rotation, grant revocation and concurrent tool requests',async()=>{
    const fresh=await authorize(owners[0])
    let response=await context.post(issuer+'/oauth/token',{form:{grant_type:'refresh_token',client_id:'synthetic-chatgpt',refresh_token:fresh.tokens.refresh_token,resource}})
    assert.equal(response.status(),200,await response.text());const refreshed=await response.json();assert.notEqual(refreshed.refresh_token,fresh.tokens.refresh_token)
    const calls=await Promise.allSettled(Array.from({length:3},()=>call(refreshed.access_token,'analytics_catalog',{})))
    assert.ok(calls.some(result=>result.status==='fulfilled'&&!result.value.isError))
    const [connection]=await store.list(owners[0]);assert.ok(connection)
    const active=await provider.AccessToken.find(refreshed.access_token)
    await store.revoke(owners[1],active.accountId);assert.ok((await call(refreshed.access_token)).structuredContent)
    await Promise.allSettled([call(refreshed.access_token),store.revoke(owners[0],active.accountId)])
    await assert.rejects(call(refreshed.access_token))
    response=await context.post(issuer+'/oauth/token',{form:{grant_type:'refresh_token',client_id:'synthetic-chatgpt',refresh_token:refreshed.refresh_token,resource}});assert.equal(response.status(),400)
    await store.configure(owners[1],false);await assert.rejects(call(second.tokens.access_token));await store.configure(owners[1],true);await assert.rejects(call(second.tokens.access_token))
    const oauthRevoked=await authorize(owners[1],'synthetic-claude')
    response=await context.post(issuer+'/oauth/revoke',{form:{client_id:'synthetic-claude',token:oauthRevoked.tokens.refresh_token,token_type_hint:'refresh_token'}});assert.equal(response.status(),200)
    await assert.rejects(call(oauthRevoked.tokens.access_token))
    response=await context.post(issuer+'/oauth/token',{form:{grant_type:'refresh_token',client_id:'synthetic-claude',refresh_token:oauthRevoked.tokens.refresh_token,resource}});assert.equal(response.status(),400)
  })
  await t.test('encrypted private artifacts and safe journal; runtime defaults disabled',async()=>{
    const rows=await ledger.$queryRaw`SELECT value FROM mcp_private."Artifact" LIMIT 100`
    assert.ok(rows.every(row=>!row.value.includes('accountId')&&!row.value.includes('access_token')))
    const logs=await ledger.$queryRaw`SELECT connection,tool,outcome FROM mcp_private."Journal" ORDER BY id DESC LIMIT 100`
    assert.ok(logs.length);assert.ok(logs.every(row=>/^[a-f0-9]{64}$/.test(row.connection)&&['analytics_summary','analytics_catalog','transport'].includes(row.tool)&&['allowed','denied'].includes(row.outcome)))
    assert.ok(!JSON.stringify(logs).includes('SECRET_PERSON'))
    const disabled=createServer(createMcpApp({}).app);await new Promise(resolve=>disabled.listen(0,'127.0.0.1',resolve))
    try{assert.equal((await context.get('http://127.0.0.1:'+disabled.address().port+'/mcp')).status(),404)}finally{await new Promise(resolve=>disabled.close(resolve))}
  })
  await t.test('atomic quotas and concurrent code redemption; revocation before exchange',async()=>{
    const sharedScope='synthetic-race-'+randomUUID()
    const admissions=await Promise.allSettled(Array.from({length:5},()=>store.quota(sharedScope,1)))
    assert.equal(admissions.filter(r=>r.status==='fulfilled').length,1)
    for(const result of admissions.filter(r=>r.status==='rejected'))assert.equal(result.reason.code,'RATE_LIMITED')
    const pending=await authorize(owners[0],'synthetic-chatgpt',{exchange:false})
    const redeemed=await Promise.all(Array.from({length:3},()=>context.post(issuer+'/oauth/token',{form:pending.form})))
    assert.ok(redeemed.filter(r=>r.status()===200).length<=1)
    assert.ok(redeemed.every(r=>[200,400,503].includes(r.status())))
    const revoked=await authorize(owners[0],'synthetic-chatgpt',{exchange:false})
    const code=await provider.AuthorizationCode.find(revoked.form.code);assert.ok(code)
    await store.revoke(owners[0],code.accountId)
    const rejected=await context.post(issuer+'/oauth/token',{form:revoked.form});assert.equal(rejected.status(),400)
  })
  await t.test('HTTPS canonical issuer requires authenticated loopback proxy and sets secure OAuth cookies',async()=>{
    const expected='https://synthetic.example.test',secret=randomBytes(32).toString('base64url')
    const secure=createMcpApp({enabled:true,issuer:expected,clients:clients.map(client=>({...client,redirect_uris:['https://claude.ai/api/mcp/auth_callback']})),cookieKeys:[randomBytes(48).toString('base64url')],jwks:{keys:[key]},store,analytics,trustedProxySecret:secret})
    const local=createServer(secure.app);await new Promise(resolve=>local.listen(0,'127.0.0.1',resolve))
    const url='http://127.0.0.1:'+local.address().port,good={Host:'synthetic.example.test','x-forwarded-host':'synthetic.example.test','x-forwarded-proto':'https','x-legalhub-proxy':secret}
    try{
      assert.equal((await context.get(url+'/.well-known/openid-configuration',{headers:{...good,'x-legalhub-proxy':'wrong'}})).status(),403)
      assert.equal((await context.get(url+'/.well-known/openid-configuration',{headers:{...good,'x-forwarded-proto':'http'}})).status(),403)
      assert.equal((await (await context.get(url+'/.well-known/openid-configuration',{headers:good})).json()).issuer,expected)
      const auth=new URLSearchParams({response_type:'code',client_id:'synthetic-chatgpt',redirect_uri:'https://claude.ai/api/mcp/auth_callback',resource:expected+'/mcp',scope:'analytics:read',code_challenge:'a'.repeat(43),code_challenge_method:'S256',state:randomUUID()})
      const response=await context.get(url+'/oauth/authorize?'+auth,{headers:good,maxRedirects:0})
      assert.equal(response.status(),303)
      const cookies=response.headersArray().filter(row=>row.name.toLowerCase()==='set-cookie');assert.ok(cookies.length);assert.ok(cookies.every(row=>/; secure/i.test(row.value)&&/; httponly/i.test(row.value)))
    }finally{await new Promise(resolve=>local.close(resolve))}
  })
  console.log('MCP_E2E_COMPLETED synthetic OAuth PKCE consent tokens tool_calls two_tenants live_authority revocation concurrency encrypted_store safe_journal default_off; no external provider or Production')
})

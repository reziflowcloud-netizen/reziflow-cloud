import assert from 'node:assert/strict'
import { readFileSync,writeFileSync } from 'node:fs'
import { randomBytes,randomUUID,createHash } from 'node:crypto'
import { chromium } from 'playwright'
import { Client,StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

assert.equal(process.env.MCP_PUBLIC_PILOT_OPT_IN,'synthetic-only')
const config=JSON.parse(readFileSync('.qa/synthetic-pilot.json','utf8')),pilot=JSON.parse(readFileSync('.qa/pilot-public.json','utf8')),origin=new URL(pilot.url).origin
assert.equal(config.provenance,'fresh-empty-cluster-20261215');assert.ok(new URL(origin).hostname.endsWith('.trycloudflare.com'));assert.ok(Date.parse(pilot.expiresAt)>Date.now())
const evidence={url:origin,expiresAt:pilot.expiresAt,kind:'public_HTTPS_protocol_probe_not_vendor_trial',checks:[],actualVendorConnections:{ChatGPT:'not_claimed',Claude:'not_claimed'}}
const browser=await chromium.launch({headless:true})
async function call(token){const client=new Client({name:'LegalHub public synthetic protocol probe',version:'1'}),transport=new StreamableHTTPClientTransport(new URL(origin+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token}}});try{await client.connect(transport);return await client.callTool({name:'analytics_summary',arguments:{month:'2026-11',metric:'summary'}})}finally{await client.close()}}
try{
  for(const [index,actor] of config.actors.entries()){
    // Respect the live gateway's shared edge bucket; no quota reset or bypass.
    await new Promise(r=>setTimeout(r,61000-(Date.now()%60000)))
    const context=await browser.newContext(),page=await context.newPage();page.on('response',r=>{if(new URL(r.url()).pathname==='/api/auth/login')console.log('password response',r.status())});page.on('pageerror',e=>console.log('page error',e.name))
    try{
      await page.goto(origin+'/login')
      await page.getByLabel('Email',{exact:true}).fill(actor.email);await page.getByLabel('Password',{exact:true}).fill('wrong')
      await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/auth/login')&&r.status()===401),page.getByRole('button',{name:'Sign in',exact:true}).click()])
      await page.getByLabel('Password',{exact:true}).fill(config.password)
      await Promise.all([page.waitForURL(origin+'/settings/ai-connections'),page.getByRole('button',{name:'Sign in',exact:true}).click()])
      const cookie=(await context.cookies()).find(c=>c.name==='auth-token');assert.ok(cookie?.secure&&cookie.httpOnly&&cookie.sameSite==='Lax');assert.equal(cookie.domain,new URL(origin).hostname)
      await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/mcp-connections')&&r.request().method()==='POST'&&r.status()===200),page.getByRole('button',{name:'Enable this synthetic organization',exact:true}).click()])
      const clientId=index?'legalhub-synthetic-claude':'legalhub-synthetic-chatgpt',callback=config.clients.find(c=>c.client_id===clientId).redirect_uris[0],verifier=randomBytes(32).toString('base64url'),state=randomUUID()
      const params=new URLSearchParams({response_type:'code',client_id:clientId,redirect_uri:callback,scope:'analytics:read offline_access',resource:origin+'/mcp',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',state})
      let response=await context.request.get(origin+'/oauth/authorize?'+params,{maxRedirects:0});assert.equal(response.status(),303)
      const consent=new URL(response.headers().location,origin).href
      response=await context.request.get(consent);assert.equal(response.status(),200)
      const html=await response.text();assert.ok(html.includes(new URL(callback).hostname));const csrf=html.match(/name="csrf" value="([^"]+)"/)[1]
      response=await context.request.post(consent,{headers:{Origin:origin},form:{csrf,decision:'allow'},maxRedirects:0});assert.equal(response.status(),303)
      response=await context.request.get(new URL(response.headers().location,origin).href,{maxRedirects:0});assert.equal(response.status(),303)
      const result=new URL(response.headers().location);assert.equal(result.origin,new URL(callback).origin);assert.equal(result.searchParams.get('iss'),origin);assert.equal(result.searchParams.get('state'),state)
      // Final vendor callback is NOT fetched. A protocol probe is not a vendor trial.
      response=await context.request.post(origin+'/oauth/token',{form:{grant_type:'authorization_code',code:result.searchParams.get('code'),code_verifier:verifier,redirect_uri:callback,client_id:clientId,resource:origin+'/mcp'}});assert.equal(response.status(),200)
      const tokens=await response.json(),summary=await call(tokens.access_token);assert.equal(summary.structuredContent.metrics.leads_created.value,index?5:10)
      const connections=await (await context.request.get(origin+'/api/mcp-connections')).json(),connection=connections.connections.find(c=>c.client===clientId&&!c.revoked);assert.ok(connection)
      assert.equal((await context.request.post(origin+'/api/mcp-connections',{headers:{Origin:origin},data:{action:'revoke',id:connection.id}})).status(),200)
      await assert.rejects(call(tokens.access_token))
      assert.equal((await context.request.post(origin+'/api/mcp-connections',{headers:{Origin:origin},data:{action:'configure',enabled:false}})).status(),200)
      evidence.checks.push({organization:index?'B':'A',realPasswordFormLogin:'PASS',wrongPassword:'401',cookies:'Secure_HttpOnly_SameSiteLax_host_only',OAuthConsentAndPKCE:'PASS',summaryLeads:index?5:10,revocation:'PASS',organizationDisabledAfterProbe:true})
    }finally{await context.close()}
  }
  assert.equal((await fetch(origin+'/_next/image')).status,404)
  assert.equal((await fetch(origin+'/api/auth/register',{method:'POST'})).status,404)
  evidence.legacyNextNetworkServer='not_running_or_exposed';evidence.finishedAt=new Date().toISOString();writeFileSync('.qa/mcp-public-evidence.json',JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence))
}finally{await browser.close()}

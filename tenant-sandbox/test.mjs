import test from 'node:test'
import bcrypt from 'bcryptjs'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { randomBytes,randomUUID,createHash } from 'node:crypto'
import { chromium } from 'playwright'
import { PrismaClient } from '@prisma/client'
import { Client,StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { signToken } from '../src/lib/authToken.ts'
import { createTenantConsentApp,targetUrls } from './app.mjs'

const urls=targetUrls()
const db=new PrismaClient({datasourceUrl:urls.crm}), ledger=new PrismaClient({datasourceUrl:urls.ledger})
const chat='synthetic-chatgpt',claude='synthetic-claude'
const key=randomBytes(32).toString('base64')
process.env.JWT_SECRET=randomBytes(48).toString('base64url')
delete process.env.SHARED_DEMO_BINDING
async function tenant(count){
  const org=await db.organization.create({data:{name:'Example '+count,slug:'tenant-sandbox-'+randomUUID()}})
  const password=randomBytes(32).toString('base64url')
  const u=await db.user.create({data:{name:'Administrator',role:'admin',organizationId:org.id,email:randomUUID()+'@example.invalid',password:await bcrypt.hash(password,12)}})
  await db.lead.createMany({data:Array.from({length:count},()=>({organizationId:org.id,createdAt:new Date('2026-11-12T12:00Z')}))})
  const reference='qa-'+randomUUID()
  await ledger.$executeRaw`INSERT INTO mcp_private."Organization" (organization,enabled,consent_actor,consent_version,consent_reference,consent_at)
    VALUES (${org.id},true,${u.id},'aggregate-v1',${reference},now())`
  return {email:u.email,password,pin:{id:u.id,organizationId:org.id,reference},actor:{id:u.id,organizationId:org.id,sessionVersion:0,role:'admin'}}
}
test('isolated opt-in → OAuth PKCE → protected organization reports → provider revocation',async t=>{
  const servers=[]
  let instance,browser
  t.after(async()=>{
    await browser?.close()
    for(const s of servers)await new Promise(r=>s.close(r))
    await instance?.close()
    await Promise.all([db.$disconnect(),ledger.$disconnect()])
  })
  async function listen(handler){
    const s=createServer(handler);servers.push(s)
    await new Promise(r=>s.listen(0,'127.0.0.1',r))
    return 'http://127.0.0.1:'+s.address().port
  }
  // Match the durable pilot schema in the disposable private database.
  await ledger.$executeRawUnsafe(readFileSync(new URL('../serving/review/long-session.sql',import.meta.url),'utf8'))
  const a=await tenant(10),b=await tenant(5),other=await tenant(15)
  const disabled=await listen((await createTenantConsentApp()).app)
  assert.equal((await fetch(disabled+'/settings/ai-connections')).status,404)
  const callback=await listen((_req,res)=>{res.setHeader('content-type','text/html');res.end('<h1>Callback</h1>')})+'/callback'
  const issuer=await listen((req,res)=>instance.app(req,res))
  const resource=issuer+'/mcp',settings=issuer+'/settings/ai-connections'
  const config={enabled:true,pins:[a.pin,b.pin],key,issuer,callback,clock:()=>new Date('2026-12-15T12:00Z')}
  await assert.rejects(createTenantConsentApp({...config,pins:[a.pin,a.pin]}))
  await assert.rejects(createTenantConsentApp({...config,issuer:'https://example.invalid'}))
  instance=await createTenantConsentApp(config)
  browser=await chromium.launch()
  const ctx=await browser.newContext(), page=await ctx.newPage(), http=ctx.request
  page.setDefaultTimeout(5000)
  async function login(actor){
    await ctx.addCookies([{name:'auth-token',value:await signToken(actor),domain:'127.0.0.1',path:'/',httpOnly:true,sameSite:'Lax'}])
  }
  async function passwordLogin(tenant){
    const tab=await ctx.newPage()
    tab.setDefaultTimeout(10000)
    await tab.goto(issuer+'/login')
    await tab.locator('#email').fill(tenant.email)
    await tab.locator('#password').fill(tenant.password)
    const [response]=await Promise.all([
      tab.waitForResponse(r=>r.request().method()==='POST'&&r.url()===issuer+'/api/auth/login'),
      tab.getByRole('button',{name:'Sign in'}).click()
    ])
    assert.equal(response.status(),200)
    await tab.waitForURL(settings)
    assert.ok((await tab.locator('h1').innerText()).includes('Example'))
    await tab.goto(issuer+'/settings')
    await tab.getByRole('link',{name:'Подключения ИИ'}).click()
    await tab.waitForURL(settings)
    await tab.close()
  }
  async function settingsForm(client){
    const response=await page.goto(settings)
    assert.equal(response.status(),200)
    const form=page.locator('form').filter({has:page.locator('input[name="client"][value="'+client+'"]')})
    return {client,csrf:await form.locator('input[name="csrf"]').inputValue(),action:await form.locator('button').getAttribute('value')}
  }
  async function change(client,action){
    const form=await settingsForm(client)
    assert.equal(form.action,action)
    await page.locator('form').filter({has:page.locator('input[name="client"][value="'+client+'"]')}).locator('button').click()
    assert.notEqual((await settingsForm(client)).action,action)
    return form
  }
  async function begin(client_id){
    const verifier=randomBytes(32).toString('base64url'),state=randomUUID()
    const params=new URLSearchParams({response_type:'code',client_id,redirect_uri:callback,scope:'analytics:read offline_access',
      resource,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',state})
    const start=await page.goto(issuer+'/oauth/authorize?'+params)
    assert.equal(start.status(),200)
    assert.ok((await page.locator('body').innerText()).includes(client_id))
    return {verifier,state,client_id}
  }
  async function complete(pending,decision='allow'){
    await page.locator('button[value="'+decision+'"]').click()
    if(page.url().startsWith(issuer+'/consent/')){
      assert.match(await page.locator('body').innerText(),/CONSENT_REQUIRED|CSRF_REJECTED/)
      return null
    }
    await page.getByRole('heading',{name:'Callback'}).waitFor()
    const result=new URL(page.url())
    assert.ok(result.origin+result.pathname===callback,'OAuth callback not reached')
    assert.equal(result.searchParams.get('state'),pending.state)
    if(decision==='deny'){assert.equal(result.searchParams.get('error'),'access_denied');return null}
    const form={grant_type:'authorization_code',code:result.searchParams.get('code'),code_verifier:pending.verifier,
      redirect_uri:callback,client_id:pending.client_id,resource}
    const response=await http.post(issuer+'/oauth/token',{form})
    assert.equal(response.status(),200)
    const token=await response.json()
    assert.ok(token.access_token&&token.refresh_token)
    return {...token,client_id:pending.client_id}
  }
  async function call(token,extra={}){
    const client=new Client({name:'QA',version:'1'})
    try{
      await client.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{Authorization:'Bearer '+token.access_token}}}))
      return await client.callTool({name:'analytics_summary',arguments:{month:'2026-11',metric:'summary',...extra}})
    }finally{await client.close()}
  }
  async function expectLeads(token,n){
    const result=await call(token)
    assert.equal(result.structuredContent?.metrics.leads_created.value,n)
  }
  const refresh=async token=>http.post(issuer+'/oauth/token',{form:{grant_type:'refresh_token',client_id:token.client_id,refresh_token:token.refresh_token,resource}})
  for(const p of [other.actor,{...a.actor,id:b.actor.id},{...a.actor,sharedDemo:true},{...a.actor,sessionMode:'conference_demo'}]){
    await login(p);assert.equal((await http.get(settings)).status(),403)
  }
  await passwordLogin(a)
  const pre=await settingsForm(chat)
  assert.equal((await http.post(settings,{headers:{origin:issuer},form:{...pre,organizationId:b.actor.organizationId}})).status(),403)
  assert.equal((await http.post(settings,{headers:{origin:issuer},form:{...pre,client:claude}})).status(),403)
  assert.equal((await http.post(settings,{form:pre})).status(),403)
  assert.equal(await complete(await begin(chat)),null)
  await change(chat,'permit')
  assert.ok((await page.locator('body').innerText()).includes('Разрешено, ожидается подключение OAuth'))
  assert.equal((await http.post(settings,{headers:{origin:issuer},form:pre})).status(),403)
  assert.equal(await complete(await begin(claude)),null)
  const aChat=await complete(await begin(chat))
  await expectLeads(aChat,10)
  await settingsForm(chat)
  assert.ok((await page.locator('body').innerText()).includes('Подключено'))
  assert.equal((await call(aChat,{organizationId:b.actor.organizationId})).isError,true)
  const pending=await begin(chat)
  await passwordLogin(b)
  assert.equal(await complete(pending),null)
  assert.equal((await http.post(settings,{headers:{origin:issuer},form:pre})).status(),403)
  await change(chat,'permit')
  const bChat=await complete(await begin(chat))
  await expectLeads(bChat,5)
  await passwordLogin(a)
  await change(claude,'permit')
  assert.equal(await complete(await begin(claude),'deny'),null)
  const aClaude=await complete(await begin(claude))
  await expectLeads(aClaude,10)
  const rotated=await refresh(aClaude)
  assert.equal(rotated.status(),200)
  const replacement=await rotated.json()
  assert.ok(replacement.refresh_token && replacement.refresh_token!==aClaude.refresh_token)
  Object.assign(aClaude,replacement)
  await change(chat,'revoke')
  await assert.rejects(call(aChat))
  assert.notEqual((await refresh(aChat)).status(),200)
  await expectLeads(bChat,5)
  await expectLeads(aClaude,10)
  await change(chat,'permit')
  await assert.rejects(call(aChat))
  const current=await complete(await begin(chat))
  await expectLeads(current,10)
  const where={id:a.actor.id}
  await begin(chat)
  await db.user.update({where,data:{role:'employee'}})
  const response=await Promise.all([
    page.waitForResponse(r=>r.request().method()==='POST'&&r.url().includes('/consent/')),
    page.locator('button[value="allow"]').click()
  ])
  assert.equal(response[0].status(),403)
  assert.equal((await http.get(settings)).status(),403)
  await assert.rejects(call(current))
  assert.notEqual((await refresh(aClaude)).status(),200)
  await db.user.update({where,data:{role:'admin',restrictedAccess:true}})
  await assert.rejects(call(aClaude))
  await db.user.update({where,data:{restrictedAccess:false,sessionVersion:{increment:1}}})
  await assert.rejects(call(current))
  await passwordLogin(a)
  assert.equal((await settingsForm(chat)).action,'permit')
  await expectLeads(bChat,5)
  const receipt=createHash('sha256').update(JSON.stringify(['reports-v1',b.actor.organizationId,b.actor.id,chat])).digest('hex')
  const [lifetime]=await ledger.$queryRaw`SELECT
    EXISTS (SELECT FROM mcp_private."Connection" WHERE organization=${b.actor.organizationId}
      AND expires>now()+interval '364 days') AS durable,
    EXISTS (SELECT FROM mcp_private."Artifact" WHERE model='ProviderConsentV1' AND key=${receipt}
      AND expires>now()+interval '364 days') AS approved`
  assert.ok(lifetime.durable&&lifetime.approved)
  const real=Date.now
  try{
    Date.now=()=>real()+2*3600000
    await assert.rejects(call(bChat))
    const result=await refresh(bChat)
    assert.equal(result.status(),200)
    const next=await result.json()
    assert.ok(next.refresh_token&&next.refresh_token!==bChat.refresh_token)
    Object.assign(bChat,next)
    await expectLeads(bChat,5)
  }finally{Date.now=real}
  await db.organization.update({where:{id:b.actor.organizationId},data:{status:'inactive'}})
  await assert.rejects(call(bChat))
  console.log('TENANT_CONSENT_PASS A-B-A OAuth PKCE 10/5 provider-isolation revoke role restriction session disabled')
})

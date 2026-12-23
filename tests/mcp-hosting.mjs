import {createServer as createLoopbackReceiver} from 'node:http'
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {randomUUID,randomBytes,createHash,generateKeyPairSync} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {PrismaClient} from '@prisma/client'
import bcrypt from 'bcryptjs'
import {SignJWT} from 'jose'
import {request,chromium} from 'playwright'
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client'
import {databaseBinding,mcpHostingConfig,hostedDiscovery} from '../src/lib/mcp/hostingConfig.mjs'
import {createAnalyticsService} from '../src/lib/analytics/service.ts'
import {PostgresAnalyticsReleaseStore} from '../src/lib/analytics/releaseStore.ts'
import {assertHostingRole} from '../src/lib/mcp/hostingRoles.ts'
import {releaseDigest} from '../src/lib/analytics/releaseIdentity.ts'

const target=new URL(process.env.ANALYTICS_QA_URL||'about:blank')
assert.equal(target.hostname,'127.0.0.1');assert.ok(target.port&&target.port!=='5432');assert.equal(target.pathname,'/analytics_qa');assert.equal(target.search+target.hash,'')
const origin='http://127.0.0.1:3124',issuer=origin+'/api/legalhub',resource=issuer+'/mcp',callback='http://127.0.0.1:19092/callback'
const db=new PrismaClient({datasourceUrl:target.href}),privateTarget=new URL(target),roles=[],orgs=[],contexts=[]
privateTarget.pathname='/hosting_private_qa'
let ledger,reader,privateApp,publisher,server
const inherited=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|windir|temp|tmp|localappdata|userprofile|home)$/i.test(k)))
function psql(url,file,variable){const env={...inherited,PGHOST:url.hostname,PGPORT:url.port,PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:url.pathname.slice(1)};const vars=(Array.isArray(variable)?variable:[variable]).flatMap(v=>['-v',v]);const r=spawnSync(process.platform==='win32'?'C:/Program Files/PostgreSQL/18/bin/psql.exe':'psql',['-X','-v','ON_ERROR_STOP=1',...vars,'-f',file],{env,encoding:'utf8',timeout:20000});assert.equal(r.status,0,'Reviewed SQL profile must apply in isolated QA: '+r.stderr)}
async function stop(){if(!server)return;const p=server;server=undefined;await new Promise(resolve=>{p.once('exit',resolve);p.kill()})}
async function start(env){server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3124'],{env:{...inherited,...env,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'},windowsHide:true,stdio:'ignore'});for(let n=0;n<100;n++){try{if((await fetch(origin+'/login')).status===200)return}catch{}await new Promise(r=>setTimeout(r,200))}throw Error('HOSTED_QA_SERVER_NOT_READY')}
try{
  assert.equal(mcpHostingConfig({}),null)
  const [present]=await db.$queryRaw`SELECT 1 FROM pg_database WHERE datname='hosting_private_qa'`
  assert.equal(present,undefined,'Requires fresh separate disposable hosting database')
  await db.$executeRawUnsafe('CREATE DATABASE hosting_private_qa')
  ledger=new PrismaClient({datasourceUrl:privateTarget.href})
  const readerRole='lh_reader_qa_'+randomUUID().replaceAll('-',''),privateRole='lh_private_qa_'+randomUUID().replaceAll('-',''),publisherRole='lh_publisher_qa_'+randomUUID().replaceAll('-','');roles.push(readerRole,privateRole,publisherRole)
  for(const name of roles)await db.$executeRawUnsafe(`CREATE ROLE "${name}" LOGIN PASSWORD 'synthetic-only' NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`)
  await db.$executeRawUnsafe(`GRANT CONNECT ON DATABASE analytics_qa TO "${readerRole}"`)
  await ledger.$executeRawUnsafe(`GRANT CONNECT ON DATABASE hosting_private_qa TO "${privateRole}"`)
  await ledger.$executeRawUnsafe(`GRANT CONNECT ON DATABASE hosting_private_qa TO "${publisherRole}"`)
  const legacyRls=JSON.parse(readFileSync('tests/fixtures/crm-rls-baseline.json','utf8'))
  for(const name of legacyRls.tables){assert.match(name,/^[A-Za-z_][A-Za-z0-9_]*$/);await db.$executeRawUnsafe('ALTER TABLE public."'+name+'" ENABLE ROW LEVEL SECURITY')}
  psql(target,'scripts/security/mcp-crm-reader.sql','reader_role='+readerRole)
  psql(target,'scripts/security/crm-analytics-reader-rls-profile.sql','reader_role='+readerRole)
  psql(privateTarget,'scripts/security/mcp-private-store.sql',['runtime_role='+privateRole,'publisher_role='+publisherRole])
  const readerUrl=new URL(target);readerUrl.username=readerRole;readerUrl.password='synthetic-only'
  const privateUrl=new URL(privateTarget);privateUrl.username=privateRole;privateUrl.password='synthetic-only'
  reader=new PrismaClient({datasourceUrl:readerUrl.href});privateApp=new PrismaClient({datasourceUrl:privateUrl.href})
  const publisherUrl=new URL(privateUrl);publisherUrl.username=publisherRole;publisher=new PrismaClient({datasourceUrl:publisherUrl.href})
  for(const sql of ['SELECT password FROM "User"','SELECT * FROM "Payment"','INSERT INTO "Lead" (id) VALUES (\'forbidden\')','CREATE TABLE public.forbidden (id int)'])await assert.rejects(reader.$executeRawUnsafe(sql),e=>e.meta?.code==='42501')
  for(const sql of ['UPDATE analytics_private."Release" SET payload=\'{}\' WHERE false','DELETE FROM analytics_private."Release" WHERE false','DELETE FROM mcp_private."Journal" WHERE false','SELECT * FROM mcp_private."ControlAudit"'])await assert.rejects(privateApp.$executeRawUnsafe(sql),e=>e.meta?.code==='42501')
  await assertHostingRole(reader,readerRole,'crm')
  // Catalog predicate order is not guaranteed: the sequence privilege function
  // must never see table/index OIDs, and must still reject real sequence access.
  for(const settings of [['enable_seqscan'],['enable_indexscan','enable_bitmapscan']]){
    try{
      for(const setting of settings)await reader.$executeRawUnsafe('SET '+setting+'=off')
      await assertHostingRole(reader,readerRole,'crm')
    }finally{for(const setting of settings)await reader.$executeRawUnsafe('RESET '+setting)}
  }
  await db.$executeRawUnsafe('GRANT USAGE ON SEQUENCE public."User_id_seq" TO "'+readerRole+'"')
  try{await assert.rejects(assertHostingRole(reader,readerRole,'crm'),/READ_ROLE_REQUIRED/)}
  finally{await db.$executeRawUnsafe('REVOKE USAGE ON SEQUENCE public."User_id_seq" FROM "'+readerRole+'"')}
  await assertHostingRole(reader,readerRole,'crm')
  await db.$executeRawUnsafe('GRANT SELECT(email) ON public."User" TO "'+readerRole+'"')
  await assert.rejects(assertHostingRole(reader,readerRole,'crm'),/READ_ROLE_REQUIRED/)
  await db.$executeRawUnsafe('REVOKE SELECT(email) ON public."User" FROM "'+readerRole+'"')
  await assertHostingRole(reader,readerRole,'crm')
  await ledger.$executeRawUnsafe('GRANT INSERT ON analytics_private."Release" TO "'+privateRole+'"')
  await assert.rejects(assertHostingRole(privateApp,privateRole,'private'),/PRIVATE_ROLE_REFUSED/)
  await ledger.$executeRawUnsafe('REVOKE INSERT ON analytics_private."Release" FROM "'+privateRole+'"')
  const owners=[]
  const hashes=new Map()
  for(const count of [10,5]){
    const org=await db.organization.create({data:{name:'ARTIFICIAL HOSTED QA',slug:'hosted-'+randomUUID()}});orgs.push(org.id)
    const password=randomBytes(24).toString('base64url'),u=await db.user.create({data:{organizationId:org.id,role:'admin',name:'Synthetic organization representative',email:randomUUID()+'@example.test',password:await bcrypt.hash(password,10)}})
    await db.lead.createMany({data:Array.from({length:count},()=>({organizationId:org.id,fullName:'Synthetic only',createdAt:new Date('2026-11-10Z'),source:'manual',status:'Новый'}))})
    owners.push({...u,password,expected:count})
    await createAnalyticsService(reader,new PostgresAnalyticsReleaseStore(publisher),()=>new Date('2026-12-15T12:00Z')).query({id:u.id,organizationId:org.id,sessionVersion:0},{month:'2026-11',metric:'summary'})
    const [release]=await ledger.$queryRaw`SELECT payload FROM analytics_private."Release" WHERE organization=${org.id} AND month='organization-v2'`
    hashes.set(org.id,releaseDigest(org.id,'organization-v2',release.payload))
  }
  const key=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'});Object.assign(key,{kid:randomUUID(),alg:'RS256',use:'sig'})
  const manifest={version:1,issuer,projectId:'prj_gMUViebCat7Kp7c9WuvMZiiCNQFe',crmBinding:databaseBinding(readerUrl.href),privateBinding:databaseBinding(privateUrl.href),crmRole:readerRole,privateRole,pilots:owners.map(u=>({organization:u.organizationId,consentActorId:u.id,consentReference:'synthetic-explicit-owner-consent',releaseHash:hashes.get(u.organizationId)})),clients:['hosted-chatgpt-qa','hosted-claude-qa'].map((client_id,i)=>({client_id,redirect_uris:[callback,i?'https://claude.ai/api/mcp/auth_callback':'https://chatgpt.com/connector_platform_oauth_redirect'],response_types:['code'],grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'}))}
  const raw=JSON.stringify(manifest),env={DATABASE_URL:target.href,JWT_SECRET:'synthetic-hosting-'+randomBytes(48).toString('base64url'),MCP_ENABLED:'true',MCP_HOSTING_MODE:'vercel',MCP_DATA_MODE:'synthetic',MCP_ANALYTICS_DATABASE_URL:readerUrl.href,MCP_PRIVATE_DATABASE_URL:privateUrl.href,MCP_DEPLOYMENT_MANIFEST:raw,MCP_DEPLOYMENT_MANIFEST_SHA256:createHash('sha256').update(raw).digest('hex'),MCP_COOKIE_KEYS:JSON.stringify([randomBytes(48).toString('base64url')]),MCP_JWKS:JSON.stringify({keys:[key]}),MCP_PRIVATE_KEY:randomBytes(32).toString('base64')}
  assert.equal(mcpHostingConfig(env).issuer,issuer)
  const unsigned=structuredClone(manifest)
  delete unsigned.pilots[0].consentActorId
  const invalid=JSON.stringify(unsigned)
  assert.throws(()=>mcpHostingConfig({...env,MCP_DEPLOYMENT_MANIFEST:invalid,MCP_DEPLOYMENT_MANIFEST_SHA256:createHash('sha256').update(invalid).digest('hex')}),/CONFIGURATION_REFUSED/)
  assert.throws(()=>mcpHostingConfig({...env,MCP_DEPLOYMENT_MANIFEST_SHA256:'0'.repeat(64)}),/CONFIGURATION_REFUSED/)
  assert.throws(()=>mcpHostingConfig({...env,VERCEL:'1'}),/CONFIGURATION_REFUSED/)
  await start({...env,MCP_ENABLED:'false'})
  assert.equal((await fetch(resource)).status,404)
  assert.equal((await fetch(origin+'/.well-known/oauth-authorization-server/api/legalhub')).status,404)
  await stop();await start(env)
  const discovery=await (await fetch(origin+'/.well-known/oauth-authorization-server/api/legalhub')).json()
  assert.equal(discovery.issuer,issuer);assert.equal(discovery.token_endpoint,hostedDiscovery(mcpHostingConfig(env)).token_endpoint)
  assert.equal(discovery.authorization_response_iss_parameter_supported,true)
  assert.equal(discovery.authorization_response_iss_parameter_supported,hostedDiscovery(mcpHostingConfig(env)).authorization_response_iss_parameter_supported)
  const unauth=await fetch(resource,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize'})})
  assert.equal(unauth.status,401,'Bearer challenge must not redirect to CRM login');assert.match(unauth.headers.get('www-authenticate'),/resource_metadata=/)
  async function login(owner){const ctx=await request.newContext();contexts.push(ctx);assert.equal((await ctx.post(origin+'/api/auth/login',{headers:{Origin:origin},data:{email:owner.email,password:owner.password}})).status(),200);return ctx}
  async function authorize(ctx,client){
    const verifier=randomBytes(32).toString('base64url'),state=randomUUID(),params=new URLSearchParams({response_type:'code',client_id:client,redirect_uri:callback,scope:'analytics:read offline_access',resource,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',state})
    let response=await ctx.get(issuer+'/oauth/authorize?'+params,{maxRedirects:0});assert.equal(response.status(),303)
    const consent=new URL(response.headers().location,origin).href;assert.ok(new URL(consent).pathname.startsWith('/api/legalhub/consent/'))
    response=await ctx.get(consent);assert.equal(response.status(),200)
    const csrf=(await response.text()).match(/name="csrf" value="([^"]+)"/)[1]
    response=await ctx.post(consent,{headers:{Origin:origin},form:{csrf,decision:'allow'},maxRedirects:0});assert.equal(response.status(),303)
    response=await ctx.get(new URL(response.headers().location,origin).href,{maxRedirects:0});assert.equal(response.status(),303)
    const returned=new URL(response.headers().location);assert.equal(returned.searchParams.get('iss'),issuer);assert.equal(returned.searchParams.get('state'),state)
    response=await ctx.post(issuer+'/oauth/token',{form:{grant_type:'authorization_code',code:returned.searchParams.get('code'),code_verifier:verifier,redirect_uri:callback,client_id:client,resource}})
    assert.equal(response.status(),200);const tokens=await response.json();assert.ok(tokens.access_token);return tokens
  }
  async function call(token,name,args){const client=new Client({name:'isolated-hosting-QA-not-vendor',version:'1'});try{await client.connect(new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{Authorization:'Bearer '+token}}}));return await client.callTool({name,arguments:args})}finally{await client.close()}}
  const secondPassword=randomBytes(24).toString('base64url')
  const other=await db.user.create({data:{organizationId:owners[0].organizationId,role:'admin',name:'Other admin',email:randomUUID()+'@example.test',password:await bcrypt.hash(secondPassword,10)}})
  const unlisted=await login({...other,password:secondPassword})
  assert.equal((await unlisted.get(origin+'/api/mcp-connections')).status(),403)
  assert.equal((await unlisted.post(origin+'/api/mcp-connections',{headers:{Origin:origin},data:{action:'configure',enabled:true,acknowledged:true}})).status(),403)
  const otherSettings=await unlisted.get(origin+'/settings')
  assert.equal(otherSettings.status(),200)
  assert.ok(!(await otherSettings.text()).includes('/settings/ai-connections'))
  const sessions=[];const tokens=[]
  for(let i=0;i<owners.length;i++){
    const ctx=await login(owners[i]);sessions.push(ctx)
    assert.equal((await ctx.post(origin+'/api/mcp-connections',{headers:{Origin:origin},data:{action:'configure',enabled:true}})).status(),403,'Owner acknowledgement mandatory')
    const before=await (await ctx.get(origin+'/api/mcp-connections')).json()
    assert.deepEqual(before.setup,[])
    const browser=await chromium.launch()
    try {
      const page=await browser.newPage({storageState:await ctx.storageState(),viewport:{width:i?390:1440,height:840}})
      page.setDefaultTimeout(12000)
      await page.goto(origin+'/settings')
      const link=page.locator('a[href="/settings/ai-connections"]').first()
      await link.waitFor({state:'attached'})
      await page.goto(origin+'/settings/ai-connections')
      const button=page.getByTestId('configure')
      await button.waitFor()
      assert.equal(await button.isDisabled(),true)
      const note=page.getByTestId('retention-note')
      assert.equal(await note.isVisible(),true)
      assert.match(await note.innerText(),/ChatGPT.*Claude/)
      assert.equal(await page.getByTestId('ack').getAttribute('aria-describedby'),await note.getAttribute('id'))
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'Consent fits viewport')
      await page.getByTestId('ack').check()
      await button.click()
      const setup=page.getByTestId('setup')
      await setup.waitFor()
      const item=setup.locator('details').nth(i)
      await item.locator('summary').click()
      assert.equal(await item.getByLabel('MCP URL').inputValue(),resource)
      assert.equal(await item.getByLabel('Client ID').inputValue(),manifest.clients[i].client_id)
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'No overflow')
      const metadata=await (await ctx.get(origin+'/api/mcp-connections')).json()
      assert.equal(metadata.setup.length,2)
      for(const row of metadata.setup)assert.deepEqual(Object.keys(row).sort(),['clientId','endpoint','provider'])
      assert.equal(JSON.stringify(metadata).includes('synthetic-explicit-owner-consent'),false)
      tokens.push(await authorize(ctx,manifest.clients[i].client_id))
      await page.getByTestId('refresh').click()
      const grant=page.getByTestId('grant')
      await grant.waitFor()
      assert.ok((await grant.innerText()).includes(i?'Claude':'ChatGPT'))
      console.log('PASS connection guide width',i?390:1440)
    } finally {await browser.close()}
    assert.equal((await call(tokens[i].access_token,'analytics_catalog',{})).isError,undefined)
    const output=await call(tokens[i].access_token,'analytics_summary',{month:'2026-11',metric:'summary'})
    assert.equal(output.structuredContent.metrics.leads_created.value,owners[i].expected)
  }
  // One approved admin uses two independent OAuth clients. No provider traffic.
  const endpoint=origin+'/api/mcp-connections'
  async function grants(ctx) {
    const response=await ctx.get(endpoint)
    assert.equal(response.status(),200)
    return (await response.json()).connections
  }
  async function summary(grant,expected) {
    const answer=await call(grant.access_token,'analytics_summary',{month:'2026-11',metric:'summary'})
    assert.equal(answer.isError,undefined)
    assert.equal(answer.structuredContent.metrics.leads_created.value,expected)
    assert.ok(Number.isFinite(Date.parse(answer.structuredContent.asOf)))
    return answer.structuredContent
  }
  async function denied(grant) {
    const response=await fetch(resource,{method:'POST',redirect:'error',
      headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',Authorization:'Bearer '+grant.access_token},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'pilot-fixture',version:'1'}}})})
    assert.equal(response.status,401,'Expected explicit bearer refusal')
    assert.equal((await response.json()).error,'invalid_token')
  }
  // OIDC account switching can return a browser continuation document instead
  // of a 303. Exercise that document with the first client's existing cookies.
  async function connectSecondProvider(ctx,client) {
    const browser=await chromium.launch()
    let returned
    const receiver=createLoopbackReceiver((req,res)=>{
      const uri=new URL(req.url,callback)
      if(uri.pathname!=='/callback'){res.writeHead(404);res.end();return}
      returned=uri
      res.setHeader('Content-Type','text/html')
      res.end('<h1>Local callback</h1>')
    })
    await new Promise((resolve,reject)=>{receiver.once('error',reject);receiver.listen(19092,'127.0.0.1',resolve)})
    try {
      const page=await browser.newPage({storageState:await ctx.storageState()})
      page.setDefaultTimeout(12000)
      const verifier=randomBytes(32).toString('base64url'),state=randomUUID()
      const params=new URLSearchParams({response_type:'code',client_id:client,redirect_uri:callback,
        scope:'openid analytics:read offline_access',resource,code_challenge:createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method:'S256',state})
      const classify=value=>{
        const url=new URL(value)
        if(url.origin===new URL(callback).origin)return 'loopback-callback'
        if(url.origin!==origin)return 'unexpected-host'
        const path=url.pathname
        return (path.startsWith('/api/legalhub/')?'prefixed':'unprefixed')+
          (path.includes('/oauth/logout')?'-logout':path.includes('/oauth/authorize')?'-authorize':path.includes('/consent/')?'-consent':path.includes('/login')?'-login':'-other')
      }
      page.on('response',r=>{if(r.request().isNavigationRequest())console.log('PILOT_NAV',classify(r.url()),r.status())})
      page.on('console',m=>{if(m.type()==='error')console.log('PILOT_BROWSER',/content security policy/i.test(m.text())?'csp':'other')})
      await page.goto(issuer+'/oauth/authorize?'+params)
      await page.getByRole('button',{name:'Allow analytics access',exact:true}).click()
      try { await page.getByRole('heading',{name:'Local callback',exact:true}).waitFor() }
      catch {
        const forms=await page.locator('form').evaluateAll(nodes=>nodes.map(f=>f.action))
        console.log('PILOT_STOP',classify(page.url()),forms.map(classify),await page.locator('button').count())
        throw Error('PILOT_CALLBACK_NOT_REACHED')
      }
      assert.ok(returned?.searchParams.get('code'))
      assert.equal(returned.searchParams.get('iss'),issuer)
      assert.equal(returned.searchParams.get('state'),state)
      const result=await ctx.post(issuer+'/oauth/token',{form:{grant_type:'authorization_code',
        code:returned.searchParams.get('code'),code_verifier:verifier,redirect_uri:callback,client_id:client,resource}})
      assert.equal(result.status(),200)
      const grant=await result.json()
      assert.ok(grant.access_token)
      return grant
    } finally { await browser.close();receiver.close() }
  }
  const alsoClaude=await connectSecondProvider(sessions[0],manifest.clients[1].client_id)
  assert.ok(alsoClaude.access_token!==tokens[0].access_token)
  const aRows=await grants(sessions[0]),bRows=await grants(sessions[1])
  assert.equal(aRows.length,2)
  assert.equal(bRows.length,1)
  assert.deepEqual(aRows.filter(row=>!row.revoked).map(row=>row.client).sort(),manifest.clients.map(row=>row.client_id).sort())
  const toRevoke=aRows.find(row=>row.client===manifest.clients[1].client_id)
  assert.ok(toRevoke && !bRows.some(row=>row.id===toRevoke.id))
  assert.deepEqual(await summary(alsoClaude,10),await summary(tokens[0],10))
  // Knowing a grant ID does not authorize another tenant to revoke it.
  const revoke={headers:{Origin:origin},data:{action:'revoke',id:toRevoke.id}}
  assert.equal((await sessions[1].post(endpoint,revoke)).status(),200)
  assert.ok((await grants(sessions[0])).every(row=>!row.revoked))
  await summary(alsoClaude,10)
  // Same cookie and existing bearer grants must consult the current database role.
  for(const restricted of [{role:'employee'},{restrictedAccess:true}]) {
    const where={id:owners[0].id}
    await db.user.update({where,data:restricted})
    try {
      assert.equal((await sessions[0].get(endpoint)).status(),403)
      assert.equal((await sessions[0].post(endpoint,revoke)).status(),403)
      await denied(alsoClaude)
      await denied(tokens[0])
      await summary(tokens[1],5)
    } finally {
      await db.user.update({where,data:{role:'admin',restrictedAccess:false}})
    }
  }
  await summary(alsoClaude,10)
  assert.equal((await sessions[0].post(endpoint,revoke)).status(),200)
  await denied(alsoClaude)
  const after=await grants(sessions[0])
  assert.equal(after.filter(row=>row.revoked).length,1)
  assert.ok(after.some(row=>row.id===toRevoke.id && row.revoked))
  await summary(tokens[0],10)
  await summary(tokens[1],5)
  console.log('DUAL_PILOT_PASS A: two clients, same dated release; employee/restricted refusal; foreign revoke no-op; single revoke denied 401; A and B controls live')
  const changed=structuredClone(manifest)
  changed.pilots[0].consentReference='another-synthetic-reference'
  const changedRaw=JSON.stringify(changed)
  await stop();await start({...env,MCP_DEPLOYMENT_MANIFEST:changedRaw,MCP_DEPLOYMENT_MANIFEST_SHA256:createHash('sha256').update(changedRaw).digest('hex')})
  assert.equal((await (await sessions[0].get(origin+'/api/mcp-connections')).json()).enabled,false)
  await assert.rejects(call(tokens[0].access_token,'analytics_catalog',{}))
  assert.equal((await call(tokens[1].access_token,'analytics_catalog',{})).isError,undefined)
  await stop();await start(env)
  assert.equal((await call(tokens[0].access_token,'analytics_summary',{month:'2026-11',metric:'summary'})).structuredContent.metrics.leads_created.value,10,'Durable tokens/releases survive process restart')
  await denied(alsoClaude)
  const [aRelease]=await ledger.$queryRaw`SELECT payload FROM analytics_private."Release" WHERE organization=${owners[0].organizationId}`
  await ledger.$executeRaw`UPDATE analytics_private."Release" SET payload=jsonb_set(payload,'{asOf}','"2026-12-15T12:00:01.000Z"') WHERE organization=${owners[0].organizationId}`
  assert.equal((await call(tokens[0].access_token,'analytics_summary',{month:'2026-11',metric:'summary'})).isError,true,'Tampered/older backup payload must not be served')
  await ledger.$executeRaw`DELETE FROM analytics_private."Release" WHERE organization=${owners[0].organizationId}`
  assert.equal((await call(tokens[0].access_token,'analytics_summary',{month:'2026-11',metric:'summary'})).isError,true,'Missing disclosure must not be recreated')
  assert.equal((await ledger.$queryRaw`SELECT count(*)::int AS n FROM analytics_private."Release" WHERE organization=${owners[0].organizationId}`)[0].n,0)
  await ledger.$executeRaw`INSERT INTO analytics_private."Release" (organization,month,payload) VALUES (${owners[0].organizationId},'organization-v2',${JSON.stringify(aRelease.payload)}::jsonb)`
  const bConnections=await (await sessions[1].get(origin+'/api/mcp-connections')).json();assert.ok(bConnections.connections.every(c=>c.client===manifest.clients[1].client_id))
  await sessions[1].post(origin+'/api/mcp-connections',{headers:{Origin:origin},data:{action:'revoke',id:bConnections.connections[0].id}})
  await assert.rejects(call(tokens[1].access_token,'analytics_catalog',{}))
  assert.equal(await privateApp.$executeRaw`UPDATE mcp_private."Connection" SET revoked=false WHERE id=${bConnections.connections[0].id}`,0,'RLS cannot resurrect a revoked connection')
  await assert.rejects(privateApp.$executeRaw`UPDATE mcp_private."Connection" SET organization=${owners[0].organizationId} WHERE id=${bConnections.connections[0].id}`,e=>e.meta?.code==='42501')
  assert.equal((await call(tokens[0].access_token,'analytics_summary',{month:'2026-11',metric:'summary'})).structuredContent.metrics.leads_created.value,10)
  // Expired grants cannot permanently consume the20-active-connection budget.
  for(let i=0;i<20;i++)await ledger.$executeRaw`INSERT INTO mcp_private."Connection" (id,organization,actor,session,client,created,expires) VALUES (${randomUUID()},${owners[0].organizationId},${owners[0].id},0,${manifest.clients[0].client_id},statement_timestamp()-interval '2 hours',statement_timestamp()-interval '1 hour')`
  const freshA=await login(owners[0]),extra=await authorize(freshA,manifest.clients[0].client_id)
  assert.equal((await call(extra.access_token,'analytics_catalog',{})).isError,undefined)
  // Correctly signed sharedDemo:true without sessionMode is still not an MCP
  // principal, even though its DB role is admin and regular CRM settings exist.
  const markedToken=await new SignJWT({id:owners[0].id,organizationId:owners[0].organizationId,sessionVersion:0,role:'admin',sharedDemo:true})
    .setProtectedHeader({alg:'HS256'}).setIssuedAt().setExpirationTime('5m').sign(new TextEncoder().encode(env.JWT_SECRET))
  const marked=await request.newContext({extraHTTPHeaders:{Cookie:'auth-token='+markedToken}});contexts.push(marked)
  assert.equal((await marked.get(endpoint)).status(),403)
  const markedSettings=await marked.get(origin+'/settings');assert.equal(markedSettings.status(),200)
  assert.doesNotMatch(await markedSettings.text(),/href=["']\/settings\/ai-connections["']/)
  const markedPage=await marked.get(origin+'/settings/ai-connections',{maxRedirects:0})
  assert.ok([303,307,308].includes(markedPage.status()));assert.equal(new URL(markedPage.headers().location,origin).pathname,'/settings')
  // Change only this owned local server's synthetic binding. Previously issued
  // bearer grants and ordinary cookies must not preserve Analytics authority.
  await stop();await start({...env,SHARED_DEMO_BINDING:owners[0].organizationId+':'+owners[0].id})
  const demoLogin=await login(owners[0])
  assert.equal((await demoLogin.get(endpoint)).status(),403)
  const demoSettings=await demoLogin.get(origin+'/settings',{maxRedirects:0});assert.ok([303,307,308].includes(demoSettings.status()));assert.equal(new URL(demoSettings.headers().location,origin).pathname,'/dashboard')
  const demoPage=await demoLogin.get(origin+'/settings/ai-connections',{maxRedirects:0});assert.ok([303,307,308].includes(demoPage.status()));assert.equal(new URL(demoPage.headers().location,origin).pathname,'/dashboard')
  await denied(extra);await denied(tokens[0])
  await stop();await start(env)
  console.log('MCP_SHARED_DEMO_PASS marked cookie without mode denied; settings control hidden/API403; current binding denies existing grants; original CRM policy retained')
  await sessions[0].post(origin+'/api/mcp-connections',{headers:{Origin:origin},data:{action:'configure',enabled:false}})
  await assert.rejects(call(tokens[0].access_token,'analytics_catalog',{}))
  const audit=await ledger.$queryRaw`SELECT kind,policy_version FROM mcp_private."ControlAudit"`
  assert.ok(audit.some(r=>r.kind==='org_enabled'&&r.policy_version==='aggregate-v1'));assert.ok(audit.some(r=>r.kind==='connection_revoked'))
  console.log('HOSTED_MCP_QA_PASS disabled404; strict reader/private roles; canonical prefixed discovery/OAuth/PKCE; actual CRM password login/designated admin consent; tools10/5; process restart; isolation/revocation. SDK integration only, not a repeated vendor trial. No Production.')
}finally{
  for(const c of contexts)await c.dispose()
  await stop();await reader?.$disconnect();await privateApp?.$disconnect();await publisher?.$disconnect();await ledger?.$disconnect()
  for(const id of orgs)await db.organization.delete({where:{id}})
  if(ledger)await db.$executeRawUnsafe('DROP DATABASE hosting_private_qa')
  for(const table of ['Organization','User','Lead','Client','Case','Service','Task'])await db.$executeRawUnsafe('DROP POLICY IF EXISTS legalhub_reader_v1 ON public."'+table+'"')
  for(const name of roles){await db.$executeRawUnsafe(`DROP OWNED BY "${name}"`);await db.$executeRawUnsafe(`DROP ROLE "${name}"`)}
  await db.$disconnect()
}

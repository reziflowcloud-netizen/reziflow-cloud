// Actual #102 login, management, signature verification and CRM reads.
// Only the paired remote MCP service is replaced with a signed, local fixture.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign, verify } from 'node:crypto'
import { mkdtempSync, readFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import https from 'node:https'
import http from 'node:http'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { chromium } from 'playwright'

const uri = process.env.AI_SETTINGS_QA_URL || ''
const port = /^postgresql:\/\/synthetic:synthetic-ci-only@127\.0\.0\.1:([1-9]\d{3,4})\/ai_settings_qa$/.exec(uri)?.[1]
assert(port && +port > 1024 && +port < 65536 && +port !== 5432)
const db = new PrismaClient({datasourceUrl:uri})
const dir = mkdtempSync(join(tmpdir(),'tenant-crm-'))
const key = join(dir,'key.pem'), cert = join(dir,'cert.pem')
const crm = generateKeyPairSync('ed25519'), peer = generateKeyPairSync('ed25519')
const issuer='https://127.0.0.1:35986/api/legalhub', base='https://localhost:35985'
const endpoint=issuer+'/organizations/tenant-controls'
const dash='/settings/ai-connections', management='/api/tenant-control'
const clients=['legalhub-organizations-chatgpt','legalhub-organizations-claude']
const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex')
const pack = (data,privateKey) => {
  const raw=JSON.stringify(data)
  return JSON.stringify([raw,sign(null,Buffer.from(raw),privateKey).toString('base64url')])
}
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|windir|temp|tmp|localappdata|userprofile|home)$/i.test(k)))
const servers=[]
let child,browser
try {
  execFileSync(process.platform==='win32'?'C:/Program Files/Git/usr/bin/openssl.exe':'openssl',
    ['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1,DNS:localhost','-keyout',key,'-out',cert],{stdio:'ignore'})
  const tls={key:readFileSync(key),cert:readFileSync(cert)}
  async function listen(port,handler){
    const srv=https.createServer(tls,handler)
    servers.push(srv)
    srv.listen(port,'127.0.0.1')
    await once(srv,'listening')
  }
  await listen(35985,(req,res)=>{
    const up=http.request({hostname:'127.0.0.1',port:35984,method:req.method,path:req.url,
      headers:{...req.headers,'x-forwarded-host':'localhost:35985','x-forwarded-proto':'https'}},r=>{
        res.writeHead(r.statusCode,r.headers)
        r.pipe(res)
      })
    up.on('error',()=>res.headersSent?res.destroy():res.writeHead(502).end())
    req.pipe(up)
  })
  const password=randomBytes(24).toString('hex'),hash=await bcrypt.hash(password,10)
  async function admin(name){
    const org=await db.organization.create({data:{name,slug:randomUUID()}})
    return db.user.create({data:{organizationId:org.id,name:'Synthetic',role:'admin',password:hash,email:randomUUID()+'@example.invalid'}})
  }
  const user=await admin('Example A'),pilot=await admin('Example pilot'),other=await admin('Other'),shared=await admin('Shared')
  const pin={id:user.id,organizationId:user.organizationId,reference:'consent-'+randomUUID()}
  const config={enabled:true,pilot:'TestRezidents',pin:{id:pilot.id,organizationId:pilot.organizationId},
    issuer,crmOrigin:base,authorityOrigin:'https://synthetic.example.test',clients:['pilot-a','pilot-b'],
    release:digest('qa'),consent:'qa',callbacks:['https://a.example.test/cb','https://b.example.test/cb']}
  let scope
  const items=clients.map((client,i)=>({client,label:i?'Claude':'ChatGPT',mode:'off',granted:'off',connected:false,csrf:digest(client)}))
  await listen(35986,async(req,res)=>{
    try{
      if(req.method==='GET' && req.url==='/api/legalhub/organizations/bridge'){
        res.setHeader('content-type','text/html')
        return res.end('<h1>Signed OAuth handoff</h1>')
      }
      assert.equal(req.method,'POST')
      assert.equal(req.url,'/api/legalhub/organizations/tenant-controls')
      let raw=''
      for await(const part of req)raw+=part
      const [text,sig]=JSON.parse(raw)
      assert(verify(null,Buffer.from(text),crm.publicKey,Buffer.from(sig,'base64url')))
      const q=JSON.parse(text),d=q.data
      assert.equal(q.audience,endpoint)
      scope=q.scope
      let payload
      if(d.action==='status')payload=d.organizationId===pin.organizationId?pin:null
      else if(d.action==='issue'){
        assert.equal(d.actor.id,pin.id)
        assert.equal(d.actor.organizationId,pin.organizationId)
        assert.equal(d.client,clients[0])
        payload=[randomBytes(32).toString('hex'),randomBytes(32).toString('hex')]
      }
      else{
        assert.equal(d.action,'controls')
        assert.equal(d.actor.id,pin.id)
        assert.equal(d.actor.organizationId,pin.organizationId)
        if(d.change){
          const item=items.find(i=>i.client===d.change.client)
          assert.equal(item.csrf,d.change.csrf)
          item.mode=d.change.mode
          item.csrf=digest(randomUUID())
          item.granted='off'
          item.connected=false
        }
        payload={items,name:'Example A',resource:issuer+'/organizations/mcp'}
      }
      const proof={challenge:digest(q),time:Date.now(),payload:digest(payload)}
      res.end(JSON.stringify([payload,pack(proof,peer.privateKey)]))
    }catch{res.writeHead(403).end()}
  })
  const flags={currentManagement:true,config,signing:crm.privateKey.export({format:'pem',type:'pkcs8'}),
    tenantAccess:{enabled:true,peer:peer.publicKey.export({format:'pem',type:'spki'})}}
  child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','35984'],{
    stdio:'ignore',windowsHide:true,env:{...env,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',DATABASE_URL:uri,
      NODE_EXTRA_CA_CERTS:cert,MCP_BRIDGE_ENABLED:'true',BRIDGE_CONFIG:JSON.stringify(flags),
      JWT_SECRET:randomBytes(48).toString('hex'),SHARED_DEMO_BINDING:shared.organizationId+':'+shared.id}})
  let ready=false
  for(let n=0;n<160&&!ready;n++){
    assert.equal(child.exitCode,null)
    try{ready=(await fetch('http://127.0.0.1:35984/login')).ok}catch{}
    if(!ready)await pause(250)
  }
  assert(ready)
  browser=await chromium.launch({args:['--no-proxy-server','--host-resolver-rules=MAP localhost 127.0.0.1, EXCLUDE 127.0.0.1']})
  async function login(person){
    const ctx=await browser.newContext({ignoreHTTPSErrors:true})
    const response=await ctx.request.post(base+'/api/auth/login',{data:{email:person.email,password},headers:{Origin:base}})
    assert.equal(response.status(),200)
    return ctx
  }
  for(const person of [other,shared,pilot]){
    const ctx=await login(person)
    const result=await ctx.request.get(base+dash,{maxRedirects:0})
    assert.equal(result.status(),person===pilot?200:307)
    assert.equal((await ctx.request.get(base+management,{maxRedirects:0})).status(),403)
    await ctx.close()
  }
  const ctx=await login(user)
  const page=await ctx.newPage()
  page.setDefaultTimeout(10000)
  const chat=clients[0],claude=clients[1]
  for(const width of [390,1440]){
    await page.setViewportSize({width,height:844})
    await page.goto(base+'/settings')
    await page.locator('a[href="'+dash+'"]').click()
    await page.waitForURL(base+dash)
    await page.locator('[data-testid="'+chat+'"][data-mode="off"]').waitFor()
    await page.getByTestId(chat+'-current').click()
    await page.locator('[data-testid="'+chat+'"][data-mode="current"][data-connected="false"]').waitFor()
    await page.getByTestId(claude+'-reports').click()
    await page.locator('[data-testid="'+claude+'"][data-mode="reports"]').waitFor()
    await page.getByTestId(chat).locator('summary').click()
    assert.equal(await page.getByTestId(chat).locator('input').first().inputValue(),issuer+'/organizations/mcp')
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    const consent=await ctx.newPage()
    consent.setDefaultTimeout(10000)
    consent.on('requestfailed', r=>console.log('CONSENT_FAILED',r.method(),r.failure()?.errorText?.split(' ')[0]))
    consent.on('response', r=>console.log('CONSENT_HTTP',r.request().method(),new URL(r.url()).origin===base?'crm':'issuer',r.status()))
    consent.on('console', m=>{if(/Content Security Policy/i.test(m.text()))console.log('CONSENT_CSP',m.type(),m.text().includes('report-only')?'report':'enforced')})
    const uid=randomBytes(32).toString('hex')
    const screen=await consent.goto(base+'/api/tenant-bridge?uid='+uid+'&client='+chat)
    assert.equal(screen.status(),200)
    assert.ok(screen.headers()['content-security-policy'].includes("form-action 'self' "+new URL(issuer).origin))
    await consent.getByRole('button',{name:'Продолжить'}).click()
    await consent.getByRole('heading',{name:'Signed OAuth handoff'}).waitFor()
    assert.ok(consent.url().startsWith(issuer+'/organizations/bridge#'+uid+'.'))
    await consent.close()
    await page.bringToFront()
    console.log('TENANT_OAUTH_CSP_REDIRECT_PASS',width)
    items[0].connected=true
    items[0].granted='reports'
    await page.reload()
    await page.locator('[data-testid="'+chat+'"][data-granted="reports"][data-mode="current"][data-connected="true"]').waitFor()
    await page.getByTestId(chat+'-off').click()
    await page.locator('[data-testid="'+chat+'"][data-mode="off"]').waitFor()
    assert.equal(await page.getByTestId(claude).getAttribute('data-mode'),'reports')
    await page.getByTestId(claude+'-off').click()
    await page.locator('[data-testid="'+claude+'"][data-mode="off"]').waitFor()
    assert(!(await page.content()).includes('PRIVATE KEY'))
    console.log('TENANT_SETTINGS_BROWSER_PASS',width)
  }
  const post=await ctx.request.post(base+management,{headers:{origin:'https://other.invalid'},form:{client:chat,csrf:items[0].csrf,mode:'current'}})
  assert.equal(post.status(),403)
  const decision=base+'/api/tenant-bridge?tenant=1'
  const pinData=JSON.stringify([scope,pin.organizationId,pin.id,pin.reference])
  const signedPin={...pin,signature:sign(null,Buffer.from(pinData),crm.privateKey).toString('base64url')}
  async function authorize(actor,signing=peer.privateKey){
    const context=await browser.newContext({ignoreHTTPSErrors:true})
    const data={actor,pin:signedPin,cmd:{action:'authorize'}}
    const q={scope,audience:decision,nonce:randomBytes(32).toString('hex'),time:Date.now(),data}
    const result=await context.request.post(decision,{data:pack(q,signing)})
    const status=result.status()
    await context.close()
    return status
  }
  const actor={id:user.id,organizationId:user.organizationId,sessionVersion:0}
  assert.equal(await authorize(actor),200)
  assert.equal(await authorize(actor,crm.privateKey),403)
  assert.equal(await authorize({...actor,organizationId:other.organizationId}),403)
  await db.user.update({where:{id:user.id},data:{role:'employee'}})
  assert.equal(await authorize(actor),403)
  assert.equal((await ctx.request.get(base+management)).status(),403)
  assert.equal((await ctx.request.get(base+dash,{maxRedirects:0})).status(),307)
  console.log('TENANT_SIGNED_BRIDGE_PASS active stale foreign forged role CSRF')
}finally{
  await browser?.close()
  if(child?.exitCode===null){const exited=once(child,'exit');child.kill();await exited}
  for(const srv of servers){srv.closeAllConnections();await new Promise(r=>srv.close(r))}
  for(const file of [key,cert])try{unlinkSync(file)}catch{}
  rmdirSync(dir)
  await db.$disconnect()
}

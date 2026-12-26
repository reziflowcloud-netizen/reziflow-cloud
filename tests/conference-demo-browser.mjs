// Disposable loopback database, local TLS and Chromium only. Never log cookie values.
import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {readFileSync,mkdtempSync,rmSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import https from 'node:https'
import http from 'node:http'
import {setTimeout as delay} from 'node:timers/promises'
import {PrismaClient} from '@prisma/client'
import bcrypt from 'bcryptjs'
import {seedPublicDemo} from '../scripts/demo-public.mjs'
import {chromium} from 'playwright'

const uri=new URL(process.env.AI_SETTINGS_QA_URL)
assert.equal(uri.hostname,'127.0.0.1')
assert.equal(uri.protocol,'postgresql:')
assert.equal(uri.username,'synthetic')
assert(uri.password==='synthetic-ci-only')
assert(+uri.port>1024&&uri.port!=='5432'&&!uri.search&&!uri.hash)
assert(['/demo696_qa','/ai_settings_qa'].includes(uri.pathname))
const db=new PrismaClient({datasourceUrl:uri.href})
const directory=mkdtempSync(join(tmpdir(),'conference-'))
const key=join(directory,'key.pem'),cert=join(directory,'cert.pem')
const local='http://127.0.0.1:35463'
const hosts=['app.legalhubcrm.test','legalhubcrm.test']
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|windir|temp|tmp|localappdata|userprofile|home)$/i.test(k)))
const ids=[],trace=[]
let browser,server,proxy
const stop=async()=>{if(server?.exitCode===null){const done=once(server,'exit');server.kill();await done}}
try{
  execFileSync(process.platform==='win32'?'C:/Program Files/Git/usr/bin/openssl.exe':'openssl',
    ['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=legalhubcrm.test','-keyout',key,'-out',cert],{stdio:'ignore'})
  proxy=https.createServer({key:readFileSync(key),cert:readFileSync(cert)},(req,res)=>{
    const host=req.headers.host
    if(!hosts.some(h=>host===h+':35464'))return res.writeHead(400).end()
    const path=req.url.split('?')[0]
    const upstream=http.request({hostname:'127.0.0.1',port:35463,path:req.url,method:req.method,
      headers:{...req.headers,'x-forwarded-host':host,'x-forwarded-proto':'https'}},r=>{
      const headers={...r.headers}
      if(headers.location){
        const url=new URL(headers.location,'https://'+host)
        // Next start uses its internal listener as the origin on loopback.
        if(url.hostname==='127.0.0.1'||url.hostname==='localhost')headers.location='https://'+host+url.pathname+url.search
        else assert.equal(url.host,host)
      }
      const auth=headers['set-cookie']?.find(s=>s.startsWith('auth-token='))
      if(['/conference/demo','/dashboard','/login','/api/auth/me'].includes(path)){
        trace.push({path,status:r.statusCode,issued:!!auth,sent:/(^|; *)auth-token=/.test(req.headers.cookie||'')})
      }
      res.writeHead(r.statusCode,headers);r.pipe(res)
    })
    upstream.on('error',()=>res.headersSent?res.destroy():res.writeHead(502).end())
    req.pipe(upstream)
  })
  proxy.listen(35464,'127.0.0.1');await once(proxy,'listening')
  for(let i=0;i<3;i++)ids.push((await db.organization.create({data:{name:'Synthetic '+i,slug:randomUUID()}})).id)
  const password=randomBytes(32).toString('hex'),hash=await bcrypt.hash(password,10)
  const create=(organizationId,role)=>db.user.create({data:{organizationId,role,email:randomUUID()+'@example.test',password:hash,name:'Fixture'}})
  const sample=await seedPublicDemo()
  const visitor={id:sample.userId,organizationId:sample.organizationId}
  const demoCase=await db.case.findFirstOrThrow({where:{organizationId:sample.organizationId,assignedToId:sample.userId},select:{id:true}})
  const unmarked=await create(ids[0],'employee'),shared=await create(ids[1],'admin'),regular=await create(ids[2],'admin')
  const other=await db.client.create({data:{organizationId:ids[2],firstName:'Synthetic',lastName:'Foreign'}})
  const start=async (person,id=String(person.id))=>{
    await stop()
    const config={enabled:true,pilot:'TestRezidents',pin:{id:regular.id,organizationId:regular.organizationId}}
    server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','35463'],{stdio:'ignore',windowsHide:true,
      env:{...env,NEXT_TELEMETRY_DISABLED:'1',DATABASE_URL:uri.href,JWT_SECRET:randomBytes(48).toString('hex'),
        SHARED_DEMO_BINDING:shared.organizationId+':'+shared.id,CONFERENCE_DEMO_USER_ID:id,
        CONFERENCE_DEMO_ORGANIZATION_ID:person.organizationId,MCP_BRIDGE_ENABLED:'true',BRIDGE_CONFIG:JSON.stringify({currentManagement:true,config})}})
    for(let n=0;n<150;n++){
      assert.equal(server.exitCode,null)
      try{if((await fetch(local+'/login')).ok)return}catch{}
      await delay(200)
    }
    assert.fail('Next start')
  }
  browser=await chromium.launch({args:['--no-proxy-server','--host-resolver-rules=MAP *.legalhubcrm.test 127.0.0.1, MAP legalhubcrm.test 127.0.0.1, MAP * ~NOTFOUND']})
  async function run(width,kind,host=hosts[0]){
    const base='https://'+host+':35464'
    const ctx=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:'block',viewport:{width,height:844}})
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort())
    const page=await ctx.newPage()
    const read=path=>page.evaluate(async p=>{const r=await fetch(p);return {status:r.status,...(p==='/api/auth/me'&&r.ok?await r.json():{})}},path)
    try{
      await page.goto(base+'/conference')
      if(kind==='shared'||kind==='regular'){
        const user=kind==='shared'?shared:regular
        assert.equal(await page.evaluate(async data=>(await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).status,{email:user.email,password}),200)
      }
      trace.length=0
      if(kind!=='shared')await page.locator('a[href^="/conference/demo"]:visible').first().click()
      else await page.goto(base+'/dashboard')
      await page.waitForLoadState('domcontentloaded')
      const me=await read('/api/auth/me')
      const url=new URL(page.url())
      const cookie=(await ctx.cookies(base)).find(c=>c.name==='auth-token')
      console.log(width,host,kind,url.pathname,me.status,trace.map(x=>[x.path,x.status,x.issued,x.sent]))
      assert.equal(url.origin,base)
      if(['collision','privileged','invalid','unmarked'].includes(kind)){
        if(process.argv.includes('--baseline')){
          assert(cookie?.secure&&cookie.httpOnly)
          assert(trace.some(x=>x.path==='/dashboard'&&x.sent&&x.status===307))
          assert.equal(url.pathname,'/login')
          assert.equal(me.status,401)
          console.log('BASELINE_OVERLAP_REPRODUCED',width)
          return
        }
        assert.equal(url.pathname,'/conference')
        assert.equal(url.searchParams.get('demo'),'unavailable')
        assert.equal(me.status,401);assert(!cookie&&!trace.some(x=>x.issued))
        assert(await page.getByRole('alert').first().isVisible())
        return
      }
      assert.equal(url.pathname,'/dashboard')
      assert(cookie?.secure&&cookie.httpOnly&&cookie.sameSite==='Lax'&&cookie.domain===host&&cookie.path==='/')
      const user=kind==='regular'?regular:kind==='shared'?shared:visitor
      assert.equal(me.status,200);assert.equal(me.id,user.id);assert.equal(me.organizationId,user.organizationId)
      assert.equal(me.isConferenceDemo,kind!=='regular')
      if(kind!=='shared')assert.equal(trace.find(x=>x.path==='/conference/demo')?.issued,kind!=='regular')
      assert(trace.some(x=>x.path==='/dashboard'&&x.sent&&x.status===200))
      if(kind==='public'){
        const results=await page.evaluate(async id=>{
          const requests=[
            ['/api/cases/'+id+'/payments','POST'],['/api/cases/'+id,'PATCH'],
            ['/api/cases/'+id,'DELETE'],['/api/billing/checkout','POST'],['/api/contact','POST'],
            ['/api/partner/referrals','POST'],['/api/auth/forgot-password','POST'],
            ['/api/mcp-connections','GET'],['/bridge?status=1','GET'],['/bridge?manage=1','GET'],
          ]
          return Promise.all(requests.map(async ([path,method])=>(await fetch(path,{method,redirect:'manual'})).status))
        },demoCase.id)
        assert.deepEqual(results,Array(results.length).fill(403))
        for(const resource of ['clients','leads','tasks','cases']){
          const response=await page.evaluate(async path=>{
            const r=await fetch(path)
            return [r.status,(await r.text()).includes('Demo')]
          },'/api/'+resource)
          assert.equal(response[0],200,resource)
          if(resource==='clients')assert(response[1],'sample client missing')
        }
        assert.equal((await read('/api/cases/'+demoCase.id)).status,200)
        assert.equal(await db.payment.count({where:{caseId:demoCase.id}}),0)
        console.log('PUBLIC_DEMO_READ_ONLY_PASS',width)
      }
      if(kind!=='regular'){
        assert.equal(me.role,'employee')
        assert.equal((await read('/api/clients/'+other.id)).status,404)
        assert.equal((await read('/api/billing')).status,403)
        assert(!await page.locator('a[href="/settings/ai-connections"]').count())
        await page.goto(base+'/settings/ai-connections')
        assert.equal(new URL(page.url()).pathname,'/dashboard')
        assert.equal((await read('/api/auth/me')).id,user.id)
      }
      const before=process.argv.includes('--released-menu')
      const admin=kind==='regular'
      const available=admin||(!before&&kind==='shared')
      if(width===390){
        await page.locator('button[aria-controls="mobile-more-sheet"]').click()
        await page.locator('#mobile-more-sheet').waitFor()
      }
      const menu=page.locator(width===390?'#mobile-more-sheet a[href="/settings"]':'a.sidebar-item[href="/settings"]')
      const shown=available||(before&&width===1440)
      if(shown){
        await menu.click({timeout:6000})
        await page.waitForURL(base+(available?'/settings':'/dashboard'),{timeout:8000})
      }else assert.equal(await menu.count(),0)
      await page.goto(base+'/settings')
      assert.equal(new URL(page.url()).pathname,available?'/settings':'/dashboard')
      const ai=page.locator('a[href="/settings/ai-connections"]')
      assert.equal(await ai.count(),admin?1:0)
      if(admin){
        // Plain CRM CI has no #98 adapter. Mock only the authorized status
        // response, never the menu, page gate, session or demo denial.
        await page.route(base+'/bridge?status=1',r=>r.fulfill({json:{chatgpt:'current',claude:'reports'}}))
        await ai.click()
        await page.waitForURL(base+'/settings/ai-connections')
      }else if(available){
        await page.locator('a[href="/settings/statuses"]').click()
        await page.waitForURL(base+'/settings/statuses')
        assert.equal((await read('/api/billing')).status,403)
      }
      await page.goto(base+'/settings/ai-connections')
      assert.equal(new URL(page.url()).pathname,admin?'/settings/ai-connections':'/dashboard')
      if(admin){
        await page.locator('[data-state="current"]').waitFor()
        await page.locator('[data-state="reports"]').waitFor()
        for(const name of ['ChatGPT','Claude'])await page.getByRole('heading',{name,exact:true}).waitFor()
      }
      assert.equal((await read('/api/auth/me')).id,user.id)
      assert.equal(await page.evaluate(async()=>(await fetch('/api/auth/logout',{method:'POST'})).status),200)
      await page.goto(base+'/settings')
      assert.equal(new URL(page.url()).pathname,'/login')
      const next=admin?shared:regular
      assert.equal(await page.evaluate(async data=>(await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).status,{email:next.email,password}),200)
      await page.goto(base+'/settings')
      assert.equal(new URL(page.url()).pathname,before&&admin?'/dashboard':'/settings')
      assert.equal((await read('/api/auth/me')).id,next.id)
      assert.equal(await ai.count(),admin?0:1)
      console.log('MENU_PASS',host,width,kind,{shown,available,admin})
    }finally{await ctx.close()}
  }
  if(!process.argv.includes('--baseline')){
    await start(visitor)
    for(const width of [390,1440]){
      for(const host of hosts)for(const kind of ['public','regular','shared'])await run(width,kind,host)
    }
  }
  await start(shared)
  for(const width of [390,1440])await run(width,'collision')
  if(!process.argv.includes('--baseline')){
    await run(390,'regular')
    await run(1440,'shared')
    await db.user.update({where:{id:shared.id},data:{role:'employee'}})
    await run(390,'collision')
    await start(unmarked)
    await run(390,'unmarked')
    await start(regular)
    await run(1440,'privileged')
    await start(visitor,visitor.id+'bad')
    await run(390,'invalid')
  }
  console.log(process.argv.includes('--baseline')?'BASELINE_CONFIRMED':'DEMO_BROWSER_PASS')
}finally{
  await browser?.close();await stop();proxy?.close()
  // The runner owns and discards this synthetic database.
  await db.$disconnect()
  rmSync(key,{force:true});rmSync(cert,{force:true});rmdirSync(directory)
}

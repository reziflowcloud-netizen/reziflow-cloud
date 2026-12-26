import {checkManualBilling} from './manual-billing-synthetic.mjs'
import {createServer,createConnection} from 'node:net'
import assert from 'node:assert/strict'
import {randomUUID,randomBytes,createHash} from 'node:crypto'
import {spawn} from 'node:child_process'
import {PrismaClient} from '@prisma/client'
import bcrypt from 'bcryptjs'
import {SignJWT} from 'jose'
import {chromium} from 'playwright'

const speedMode=process.env.CRM_SPEED_QA==='1'
const speed=speedMode?await import('./crm-speed.mjs'):null
let queries=0
const target=new URL(process.env.LEAD_ASSIGNMENT_QA_URL||'about:blank')
assert.equal(target.hostname,'127.0.0.1');assert.ok(target.port&&target.port!=='5432');assert.equal(target.pathname,'/lead_assignment_qa');assert.equal(target.search+target.hash,'')
assert.equal(target.protocol,'postgresql:');assert.equal(target.username,'synthetic');assert.equal(target.password,'synthetic-ci-only')
assert.ok(Number(target.port)>1024)
const db=new PrismaClient({datasourceUrl:speedMode?target.href+'?connect_timeout=30':target.href}),origin=speedMode?'http://127.0.0.1:3186':'http://127.0.0.1:3119',orgs=[]
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|windir|temp|tmp|localappdata|userprofile|home)$/i.test(k)))
Object.assign(env,{NODE_ENV:'production',DATABASE_URL:target.href,JWT_SECRET:'synthetic-framework-'+randomBytes(48).toString('base64url'),NEXT_TELEMETRY_DISABLED:'1'})
// Only for the disposable framework test above. Both arms share one loopback
// TCP pair per Prisma connection. Defer reply delivery, without interpreting
// bytes or adding a timer serially for every chunk in the same DB response.
function loopbackTiming() {
  let ms = 0, deliveries = 0
  const sockets = new Set()
  const listener = createServer(app => {
    const pg = createConnection({host:'127.0.0.1', port:Number(target.port)})
    const queue = []
    function close() {
      app.destroy()
      pg.destroy()
      for (const timer of queue) clearTimeout(timer)
      queue.length = 0
      sockets.delete(app)
    }
    sockets.add(app)
    for (const socket of [app, pg]) {
      socket.setNoDelay(true)
      socket.on('error',close)
      socket.once('close', close)
    }
    speed?.countQueries(app,()=>queries++)
    app.pipe(pg)
    pg.on('data', data => {
      if (!ms) return void app.write(data)
      queue.push(setTimeout(() => {
        queue.shift()
        if (!app.destroyed) {
          deliveries++
          app.write(data)
        }
      }, ms))
    })
  })
  return {
    async start(){
      await new Promise((resolve,reject) => {
        listener.once('error', reject)
        listener.listen(0, '127.0.0.1', resolve)
      })
      const url = new URL(target.href)
      url.port = String(listener.address().port)
      if(speedMode){url.searchParams.set('sslmode','disable');url.searchParams.set('connect_timeout','30')}
      return url.href
    },
    set(value) { assert.ok([0,20].includes(value)); ms = value; deliveries = 0 },
    count() { return deliveries },
    stop(){ listener.close(); for (const socket of sockets) socket.destroy() },
  }
}
const timing = loopbackTiming()

async function measureEdits(context, organizationId, foreignOrg, fixtures, delayMs) {
  for (const [name, field] of [['leads','city'],['clients','city'],['cases','caseNumber']]) {
    const model = db[name.slice(0,-1)]
    const id = fixtures.get(name).values().next().value
    const read = () => model.findFirstOrThrow({where:{id,organizationId}})
    const initial = await read()
    let expectedUpdatedAt = initial.updatedAt.toISOString()
    const headers = {Origin:origin, [name==='cases'?'X-LegalHub-Case-Write':'X-LegalHub-Entity-Write']:'versioned'}
    const patch = (key, stamp, value) => context.request.patch(origin+'/api/'+name+'/'+key, {
      headers, data:{expectedUpdatedAt:stamp,[field]:value}, maxRedirects:0
    })
    const times = []
    let value
    for (let n=0; n<33; n++) {
      value = 'fixture-'+delayMs+'-'+n
      const start = performance.now()
      const response = await patch(id, expectedUpdatedAt, value)
      try {
        const bytes = await response.body()
        const elapsed = performance.now()-start
        assert.equal(response.status(),200,name+' edit')
        const updated=JSON.parse(bytes.toString('utf8'))
        assert.equal(updated.id,id)
        assert.equal(updated[field],value)
        assert.ok(Date.parse(updated.updatedAt)>Date.parse(expectedUpdatedAt))
        expectedUpdatedAt = updated.updatedAt
        if(n>=3) times.push(elapsed)
      } finally { await response.dispose() }
    }
    const stale=await patch(id,initial.updatedAt.toISOString(),'stale')
    assert.equal(stale.status(),409,name+' stale edit')
    await stale.dispose()
    assert.equal((await read())[field],value)
    const foreign = await model.findFirstOrThrow({where:{organizationId:foreignOrg}})
    const blocked=await patch(foreign.id,foreign.updatedAt.toISOString(),'foreign')
    assert.equal(blocked.status(),404,name+' foreign edit')
    await blocked.dispose()
    assert.equal((await model.findUniqueOrThrow({where:{id:foreign.id}})).updatedAt.toISOString(),foreign.updatedAt.toISOString())
    times.sort((a,b)=>a-b)
    const percentile = p => Number(times[Math.ceil(times.length*p)-1].toFixed(2))
    console.log('SYNTHETIC_EDIT_PASS', JSON.stringify({name,delayMs,samples:times.length,warmups:3,p50ms:percentile(.5),p95ms:percentile(.95)}))
  }
}

// Local API measurement, not production latency or page render time.
// Sequential round trips include the full response body. Never log rows or cookies.
async function measureLists(context, organizationId, foreignOrg, ownerId) {
  const fixtures = new Map()
  const sentAt = new Date('2026-01-03T10:00:00.000Z')
  for (const tenant of [organizationId, foreignOrg]) {
    const own = tenant === organizationId
    const base = { organizationId: tenant, assignedToId: own ? ownerId : null }
    const ids = count => Array.from({length: own ? count : 2}, () => randomUUID())
    const sets = {leads: ids(300), clients: ids(120), cases: ids(120), tasks: ids(120)}
    if (own) for (const [key, values] of Object.entries(sets)) fixtures.set(key, new Set(values))
    await db.client.createMany({data: sets.clients.map(id => ({...base, id, firstName:'Synthetic', lastName:'Performance'}))})
    await db.case.createMany({data: sets.cases.map((id,i) => ({...base, id, clientId: sets.clients[i]}))})
    await db.task.createMany({data: sets.tasks.map(id => ({...base, id, title:'Synthetic task'}))})
    await db.lead.createMany({data: sets.leads.map(id => ({...base, id, fullName:'Synthetic lead'}))})
    await db.leadMessage.createMany({data: sets.leads.flatMap(leadId =>
      [sentAt, new Date(sentAt.getTime()-60000)].map(date =>
        ({organizationId:tenant, leadId, text:'Synthetic', sentAt:date})))})
  }
  for (const delayMs of [0,20]) {
    timing.set(delayMs)
    await sampleLists(context,fixtures,sentAt,delayMs)
    await measureEdits(context,organizationId,foreignOrg,fixtures,delayMs)
    if (delayMs) assert.ok(timing.count() >= 7*33, 'Delayed traffic reached the DB fixture')
  }
  timing.set(0)
}

async function sampleLists(context,fixtures,sentAt,delayMs) {
  for (const [name, expected] of fixtures) {
    const url = origin + '/api/' + name + (name === 'tasks' ? '' : '?view=list')
    const times = []
    let bytes = 0
    for (let iteration = 0; iteration < 33; iteration++) {
      const start = performance.now()
      const response = await context.request.get(url, {maxRedirects:0})
      try {
        const body = await response.body()
        const elapsed = performance.now() - start
        assert.equal(response.status(), 200, name)
        const rows = JSON.parse(body.toString('utf8'))
        assert.equal(rows.length, expected.size, name)
        assert.ok(rows.every(row => expected.has(row.id)) && new Set(rows.map(row=>row.id)).size === rows.length, name + ' tenant and completeness')
        if (name === 'leads') assert.ok(rows.every(row => row.lastMessageAt === sentAt.toISOString() && row.metaUnreadCount === 0), 'latest and manual messages')
        if (name === 'clients') assert.ok(rows.every(row => row.cases.length === 1 && fixtures.get('cases').has(row.cases[0].id) && row.cases[0].clientId === row.id), 'nested case isolation')
        if (iteration >= 3) {
          times.push(elapsed)
          bytes += body.length
        }
      } finally { await response.dispose() }
    }
    times.sort((a,b) => a-b)
    const percentile = p => Number(times[Math.ceil(times.length*p)-1].toFixed(2))
    console.log('SYNTHETIC_LIST_PASS', JSON.stringify({name,delayMs,rows:expected.size, samples:times.length, warmups:3, p50ms:percentile(.5), p95ms:percentile(.95), meanBytes:Math.round(bytes/times.length)}))
  }
}

let server,browser
try{
  const [a,b]=await Promise.all([0,1].map(()=>db.organization.create({data:{name:'Synthetic framework upgrade',slug:'framework-'+randomUUID()}})))
  orgs.push(a.id,b.id)
  const password=randomBytes(24).toString('base64url'),owner=await db.user.create({data:{organizationId:a.id,name:'Synthetic owner',email:randomUUID()+'@example.test',password:await bcrypt.hash(password,10),role:'owner'}})
  const foreign=await db.client.create({data:{organizationId:b.id,firstName:'Synthetic',lastName:'Foreign'}})
  const guest=await db.user.create({data:{organizationId:a.id,name:'Shared demonstration',email:randomUUID()+'@example.test',password:owner.password,role:'admin'}})
  env.SHARED_DEMO_BINDING=a.id+':'+guest.id
  env.DATABASE_URL=await timing.start()
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',new URL(origin).port],{env,stdio:'ignore',windowsHide:true})
  let ready=false
  for(let n=0;n<(speedMode?450:100);n++){try{if((await fetch(origin+'/login')).status===200){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,200))}
  assert.ok(ready,'Production build must start without Production configuration')
  browser=await chromium.launch({headless:true})
  const context=await browser.newContext(),page=await context.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{if(r.status()>=500)errors.push('HTTP'+r.status()+' '+new URL(r.url()).pathname)})
  await page.goto(origin+'/login')
  await page.locator('input[type="email"]').fill(owner.email)
  await page.locator('input[type="password"]').fill(password)
  await page.locator('button[type="submit"]').click()
  await page.waitForURL('**/dashboard')
  if(speed){
    await speed.speed({context,page,db,timing,origin,a,b,owner,queries:()=>queries})
    assert.deepEqual(errors,[])
  }else{
  const me=await context.request.get(origin+'/api/auth/me');assert.equal(me.status(),200)
  const cookies=await context.cookies(),cookie=cookies.find(x=>x.name==='auth-token')
  assert.ok(cookie?.httpOnly);assert.ok(cookie?.secure);assert.equal(cookie.sameSite,'Lax')
  const local=await db.client.create({data:{organizationId:a.id,firstName:'Synthetic',lastName:'Local'}})
  const demo=await browser.newContext()
  try {
    const headers={Origin:origin}
    const api=demo.request
    const before=await db.user.findUniqueOrThrow({where:{id:guest.id}})
    const previous=await new SignJWT({id:guest.id,organizationId:a.id,role:'admin',sessionVersion:guest.sessionVersion})
      .setProtectedHeader({alg:'HS256'}).setExpirationTime('1h').sign(new TextEncoder().encode(env.JWT_SECRET))
    assert.equal((await api.get(origin+'/api/auth/me',{headers:{cookie:'auth-token='+previous}})).status(),401)
    const login=()=>api.post(origin+'/api/auth/login',{headers,data:{email:guest.email,password}})
    assert.equal((await login()).status(),200)
    const who=await (await api.get(origin+'/api/auth/me')).json()
    assert.equal(who.id,guest.id)
    assert.equal(who.isConferenceDemo,true)
    assert.equal(who.role,'employee')
    assert.equal(who.canManageAll,false)
    const visitor=await demo.newPage()
    for(const width of [1440,390]){
      await visitor.setViewportSize({width,height:844})
      await visitor.goto(origin+'/clients')
      await visitor.getByText('Synthetic Local',{exact:true}).filter({visible:true}).first().waitFor({timeout:12000})
      assert.equal(new URL(visitor.url()).pathname,'/clients')
      assert.equal(await visitor.getByText('Synthetic Foreign').count(),0)
      assert.ok(await visitor.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    }
    await visitor.close()
    for(const path of ['/leads','/cases','/clients']) assert.equal((await api.get(origin+'/api'+path)).status(),200)
    assert.equal((await api.get(origin+'/api/billing')).status(),403)
    assert.equal((await api.get(origin+'/settings/users',{maxRedirects:0})).status(),307)
    for(const id of [owner.id,guest.id]){
      assert.equal((await api.patch(origin+'/api/users/'+id,{headers,data:{name:'Forbidden'}})).status(),403)
    }
    assert.equal((await api.post(origin+'/api/users',{headers,data:{}})).status(),403)
    assert.equal((await api.post(origin+'/api/auth/forgot-password',{headers,data:{email:guest.email}})).status(),200)
    assert.equal(await db.passwordResetToken.count({where:{userId:guest.id}}),0)
    const token=randomBytes(32).toString('hex')
    await db.passwordResetToken.create({data:{userId:guest.id,tokenHash:createHash('sha256').update(token).digest('hex'),expiresAt:new Date(Date.now()+900000)}})
    assert.equal((await api.post(origin+'/api/auth/reset-password',{headers,data:{token,password:randomUUID()}})).status(),400)
    assert.equal((await login()).status(),200)
    assert.deepEqual(await db.user.findUniqueOrThrow({where:{id:guest.id}}),before)
    assert.equal((await db.user.findUniqueOrThrow({where:{id:owner.id}})).name,owner.name)
    console.log('SHARED_DEMO_PASS login, CRM lists, privileges, reset blocked, password and identity unchanged')
  } finally {
    await demo.close()
    await db.passwordResetToken.deleteMany({where:{userId:guest.id}})
    await db.user.delete({where:{id:guest.id}})
  }
  for (const width of [1440, 390, 360]) {
    await page.setViewportSize({width, height: 844})
    for (const path of ['/leads','/clients','/cases','/tasks','/settings/users']) {
      if (width < 769 && path === '/settings/users') continue
      const endpoint = path === '/settings/users' ? '/api/users' : '/api' + path
      const [response, list] = await Promise.all([
        page.goto(origin + path),
        page.waitForResponse(r => new URL(r.url()).pathname === endpoint && r.request().method() === 'GET')
      ])
      assert.equal(response.status(), 200, path)
      assert.equal(list.status(), 200, endpoint)
      const records = await list.json()
      const heading = page.locator(width < 769 ? 'h1:visible' : '.page-title:visible').first()
      await heading.waitFor({state:'visible'})
      assert.ok((await heading.innerText()).trim(), path)
      if (path === '/clients') {
        assert.ok(records.some(row => row.firstName === 'Synthetic' && row.lastName === 'Local'))
        assert.ok(!records.some(row => row.id === foreign.id), 'Foreign client leaked into list')
        await page.getByText('Synthetic Local', {exact:true}).filter({visible:true}).first().waitFor()
        assert.equal(await page.getByText('Synthetic Foreign').count(), 0)
      }
      assert.equal(new URL(page.url()).pathname, path, 'Unexpected navigation')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      assert.ok(overflow <= 1, path + ' at ' + width + ' overflows by ' + overflow)
      console.log('CRM_PAGE_PASS', width, path)
    }
  }
  // A translated badge must agree with the configured chip, also after staff scoping.
  const employee = await db.employee.create({data:{organizationId:a.id,name:'Fixture Responsible'}})
  await db.caseStatus.createMany({data:['Новий','Other'].map(name=>({organizationId:a.id,name}))})
  const baseCase = {organizationId:a.id, clientId:local.id, employeeId:employee.id}
  const fixture = Array.from({length:41},(_,i)=>({...baseCase,
    status:['Новый','Новый','Новий','Nowa'][i] ?? 'Other'}))
  fixture.push({...baseCase,employeeId:null,status:'Новий'})
  await db.case.createMany({data:fixture})
  await page.evaluate(()=>localStorage.setItem('rezi_lang','uk'))
  let lookups=0
  page.on('request',req=>{
    if(['/api/statuses','/api/employees'].includes(new URL(req.url()).pathname))lookups++
  })
  for (const width of [1440,390]) {
    await page.setViewportSize({width,height:844})
    await page.goto(origin+'/cases')
    await page.getByRole('button',{name:/^Новий\s*\(?5\)?$/}).first().waitFor({timeout:12000})
    if (width === 1440) {
      const before=lookups
      await page.locator('select:visible').filter({has:page.locator('option[value="employee:'+employee.id+'"]')})
        .selectOption('employee:'+employee.id)
      await page.getByRole('button',{name:/^Other \(37\)$/}).waitFor()
      assert.equal(lookups,before,'staff scope must not reload catalogs')
    }
    const expected = width === 1440 ? 4 : 5
    await page.getByRole('button',{name:width===1440 ? /^Новий \(4\)$/ : /^Новий\s*5$/}).first().click()
    const rows = page.getByText('Synthetic Local',{exact:true}).filter({visible:true})
    await rows.nth(expected-1).waitFor({timeout:10000})
    assert.equal(await rows.count(),expected)
    assert.equal(new URL(page.url()).pathname,'/cases')
    console.log('CASE_STATUS_PASS',width,expected)
  }
  // The multi-value PATCH must claim the scoped version exactly once and roll
  // back valid sibling values if even one custom field belongs to another tenant.
  {
    const make=organizationId=>db.customSection.create({data:{organizationId,scope:'case',title:'Fixture',fields:{create:[{label:'A'},{label:'B'}]}},include:{fields:true}})
    const [own,other]=await Promise.all([make(a.id),make(b.id)])
    const [one,two]=own.fields
    const record=await db.case.findFirstOrThrow({where:{organizationId:a.id,clientId:local.id}})
    const path=origin+'/api/cases/'+record.id
    const patch=(expected,values)=>context.request.patch(path,{
      headers:{Origin:origin,'X-LegalHub-Case-Write':'versioned'},
      data:{expectedUpdatedAt:expected,customFieldValues:values,notes:'Fixture'},
    })
    const stamp=record.updatedAt.toISOString()
    assert.equal((await patch(stamp,{[one.id]:'invalid',[other.fields[0].id]:'foreign'})).status(),400)
    for(const key of ['0'+one.id,one.id+'e0']){
      assert.equal((await patch(stamp,{[key]:'bad'})).status(),400)
    }
    const where={recordType:'case',recordId:record.id}
    assert.equal(await db.customFieldValue.count({where}),0)
    const responses=await Promise.all(['a','b'].map(v=>patch(stamp,{[one.id]:v,[two.id]:v})))
    assert.deepEqual(responses.map(r=>r.status()).sort(),[200,409])
    const winner=await responses.find(r=>r.status()===200).json()
    assert.ok(!('statusHistory' in winner)&&!('client' in winner))
    const saved=await db.customFieldValue.findMany({where})
    assert.equal(saved.length,2)
    assert.equal(saved[0].value,saved[1].value)
    assert.equal((await patch(winner.updatedAt,{[one.id]:'next',[two.id]:''})).status(),200)
    assert.equal(await db.customFieldValue.count({where:{...where,value:'next'}}),1)
    await db.customSection.deleteMany({where:{id:{in:[own.id,other.id]}}})
    console.log('CASE_BATCH_PASS scoped, atomic, versioned insert and update')
  }
  await page.evaluate(()=>localStorage.setItem('rezi_lang','ru'))
  for (const width of [1440,390]) {
    const item = await db.case.create({data:{...baseCase,totalPaid:10.01,totalValue:100}})
    await page.setViewportSize({width,height:844})
    await page.goto(origin+'/cases/'+item.id)
    await page.getByRole('button',{name:/Оплаты/}).first().click()
    const amount = page.locator('input[type=number][step="0.01"]:visible').first()
    await amount.fill('1.23')
    const response = page.waitForResponse(r=>new URL(r.url()).pathname==='/api/cases/'+item.id+'/payments' && r.request().method()==='POST')
    const button = page.getByRole('button',{name:width===390?'Добавить оплату':'+ Добавить',exact:true}).filter({visible:true}).first()
    let posted=0
    const countPost=req=>{if(req.method()==='POST' && new URL(req.url()).pathname==='/api/cases/'+item.id+'/payments')posted++}
    page.on('request',countPost)
    await button.evaluate(el=>{el.click();el.click()})
    assert.equal((await response).status(),200)
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('input[type=number][step="0.01"]')).find(x=>x.getClientRects().length)?.value==='')
    const saved = await db.case.findUniqueOrThrow({where:{id:item.id},include:{payments:true}})
    page.off('request',countPost)
    assert.equal(posted,1,'double click must submit a single payment')
    assert.equal(saved.totalPaid,11.24)
    assert.equal(saved.payments.length,1)
    assert.equal(saved.payments[0].amount,1.23)
    assert.equal(new URL(page.url()).pathname,'/cases/'+item.id)
    // A second independent payment for the same amount commits on loopback.
    // Drop its response and verify the UI performs only a journal read.
    const paymentUrl=origin+'/api/cases/'+item.id+'/payments'
    await page.route(paymentUrl,async route=>{
      const committed=await route.fetch({maxRetries:0})
      assert.equal(committed.status(),200)
      await route.abort('failed')
    },{times:1})
    page.on('request',countPost)
    const warning=page.waitForEvent('dialog')
    await amount.fill('1.23')
    const clicked=button.click()
    const dialog=await warning
    const message=dialog.message()
    await dialog.accept()
    await clicked
    assert.match(message,/проверьте журнал оплат перед повторным вводом/)
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('input[type=number][step="0.01"]')).find(x=>x.getClientRects().length)?.value==='')
    if(width===390) assert(await button.isDisabled())
    else await button.click()
    const afterLoss=await db.case.findUniqueOrThrow({where:{id:item.id},include:{payments:true}})
    page.off('request',countPost)
    assert.equal(posted,2)
    assert.equal(afterLoss.totalPaid,12.47)
    assert.deepEqual(afterLoss.payments.map(p=>p.amount),[1.23,1.23])
    console.log('PAYMENT_LOST_RESPONSE_PASS',width)
    console.log('PAYMENT_CARD_PASS',width)
  }
  await db.case.deleteMany({where:{organizationId:a.id,clientId:local.id}})
  await db.caseStatus.deleteMany({where:{organizationId:a.id}})
  await db.employee.delete({where:{id:employee.id}})
  // Quota and timing assertions need a clean home tenant after the UI drill.
  assert.equal((await db.client.deleteMany({where:{id:local.id,organizationId:a.id}})).count,1)
  await checkManualBilling({browser,db,origin,ownerRequest:context.request,a,b})
  const changed=await context.request.patch(origin+'/api/users/'+owner.id,{headers:{Origin:origin},data:{name:'Synthetic renamed'}})
  assert.equal(changed.status(),200,'Async cookies must refresh on actual profile write')
  assert.notEqual((await context.cookies()).find(x=>x.name==='auth-token')?.value,cookie.value)
  assert.equal((await context.request.get(origin+'/api/clients/'+foreign.id)).status(),404)
  const cross=await context.request.patch(origin+'/api/users/'+owner.id,{headers:{Origin:'https://foreign.example.test'},data:{name:'Forbidden'}})
  assert.equal(cross.status(),403)
  assert.equal((await db.user.findUnique({where:{id:owner.id}})).name,'Synthetic renamed')
  await page.close()
  await measureLists(context,a.id,b.id,owner.id)
  assert.deepEqual(errors,[],'No React hydration/client or server errors')
  assert.equal((await context.request.post(origin+'/api/auth/logout',{headers:{Origin:origin}})).status(),200)
  assert.equal((await context.request.get(origin+'/api/auth/me')).status(),401)
  await context.close()
  console.log('FRAMEWORK_BROWSER_PASS actual password login, Secure cookies, authenticated pages, profile cookie refresh, tenant404, CSRF403, logout; artificial DB only')
  }
}finally{
  await browser?.close();server?.kill();timing.stop()
  for (const id of orgs) {
    const where = {organizationId:id}
    await db.task.deleteMany({where})
    await db.lead.deleteMany({where})
    await db.case.deleteMany({where})
    await db.client.deleteMany({where})
    if(speed){await db.service.deleteMany({where});await db.employee.deleteMany({where})}
    await db.organization.delete({where:{id}})
  }
  await db.$disconnect()
}

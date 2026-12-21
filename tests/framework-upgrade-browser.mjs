import {checkManualBilling} from './manual-billing-synthetic.mjs'
import assert from 'node:assert/strict'
import {randomUUID,randomBytes} from 'node:crypto'
import {spawn} from 'node:child_process'
import {PrismaClient} from '@prisma/client'
import bcrypt from 'bcryptjs'
import {chromium} from 'playwright'

const target=new URL(process.env.LEAD_ASSIGNMENT_QA_URL||'about:blank')
assert.equal(target.hostname,'127.0.0.1');assert.ok(target.port&&target.port!=='5432');assert.equal(target.pathname,'/lead_assignment_qa');assert.equal(target.search+target.hash,'')
const db=new PrismaClient({datasourceUrl:target.href}),origin='http://127.0.0.1:3119',orgs=[]
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|windir|temp|tmp|localappdata|userprofile|home)$/i.test(k)))
Object.assign(env,{NODE_ENV:'production',DATABASE_URL:target.href,JWT_SECRET:'synthetic-framework-'+randomBytes(48).toString('base64url'),NEXT_TELEMETRY_DISABLED:'1'})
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
    console.log('SYNTHETIC_LIST_PASS', JSON.stringify({name,rows:expected.size, samples:times.length, warmups:3, p50ms:percentile(.5), p95ms:percentile(.95), meanBytes:Math.round(bytes/times.length)}))
  }
}

let server,browser
try{
  const [a,b]=await Promise.all([0,1].map(()=>db.organization.create({data:{name:'Synthetic framework upgrade',slug:'framework-'+randomUUID()}})))
  orgs.push(a.id,b.id)
  const password=randomBytes(24).toString('base64url'),owner=await db.user.create({data:{organizationId:a.id,name:'Synthetic owner',email:randomUUID()+'@example.test',password:await bcrypt.hash(password,10),role:'owner'}})
  const foreign=await db.client.create({data:{organizationId:b.id,firstName:'Synthetic',lastName:'Foreign'}})
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3119'],{env,stdio:'ignore',windowsHide:true})
  let ready=false
  for(let n=0;n<100;n++){try{if((await fetch(origin+'/login')).status===200){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,200))}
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
  const me=await context.request.get(origin+'/api/auth/me');assert.equal(me.status(),200)
  const cookies=await context.cookies(),cookie=cookies.find(x=>x.name==='auth-token')
  assert.ok(cookie?.httpOnly);assert.ok(cookie?.secure);assert.equal(cookie.sameSite,'Lax')
  for(const path of ['/leads','/clients','/cases','/tasks','/settings/users']){
    const r=await page.goto(origin+path);assert.equal(r.status(),200,path)
  }
  await checkManualBilling({browser,context,db,origin,ownerRequest:context.request,a,b})
  const changed=await context.request.patch(origin+'/api/users/'+owner.id,{headers:{Origin:origin},data:{name:'Synthetic renamed'}})
  assert.equal(changed.status(),200,'Async cookies must refresh on actual profile write')
  assert.notEqual((await context.cookies()).find(x=>x.name==='auth-token')?.value,cookie.value)
  assert.equal((await context.request.get(origin+'/api/clients/'+foreign.id)).status(),404)
  const cross=await context.request.patch(origin+'/api/users/'+owner.id,{headers:{Origin:'https://foreign.example.test'},data:{name:'Forbidden'}})
  assert.equal(cross.status(),403)
  assert.equal((await db.user.findUnique({where:{id:owner.id}})).name,'Synthetic renamed')
  await measureLists(context,a.id,b.id,owner.id)
  assert.deepEqual(errors,[],'No React hydration/client or server errors')
  assert.equal((await context.request.post(origin+'/api/auth/logout',{headers:{Origin:origin}})).status(),200)
  assert.equal((await context.request.get(origin+'/api/auth/me')).status(),401)
  await context.close()
  console.log('FRAMEWORK_BROWSER_PASS actual password login, Secure cookies, authenticated pages, profile cookie refresh, tenant404, CSRF403, logout; artificial DB only')
}finally{
  await browser?.close();server?.kill()
  for (const id of orgs) {
    const where = {organizationId:id}
    await db.task.deleteMany({where})
    await db.lead.deleteMany({where})
    await db.case.deleteMany({where})
    await db.client.deleteMany({where})
    await db.organization.delete({where:{id}})
  }
  await db.$disconnect()
}

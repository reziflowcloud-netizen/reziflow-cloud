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
let server,browser
try{
  const [a,b]=await Promise.all([0,1].map(()=>db.organization.create({data:{name:'Synthetic framework upgrade',slug:'framework-'+randomUUID()}})))
  orgs.push(a.id,b.id)
  const password=randomBytes(24).toString('base64url'),owner=await db.user.create({data:{organizationId:a.id,name:'Synthetic owner',email:randomUUID()+'@example.test',password:await bcrypt.hash(password,10),role:'owner'}})
  const foreign=await db.client.create({data:{organizationId:b.id,firstName:'Synthetic',lastName:'Foreign'}})
  await db.client.create({data:{organizationId:a.id,firstName:'Synthetic',lastName:'Local'}})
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
  const changed=await context.request.patch(origin+'/api/users/'+owner.id,{headers:{Origin:origin},data:{name:'Synthetic renamed'}})
  assert.equal(changed.status(),200,'Async cookies must refresh on actual profile write')
  assert.notEqual((await context.cookies()).find(x=>x.name==='auth-token')?.value,cookie.value)
  assert.equal((await context.request.get(origin+'/api/clients/'+foreign.id)).status(),404)
  const cross=await context.request.patch(origin+'/api/users/'+owner.id,{headers:{Origin:'https://foreign.example.test'},data:{name:'Forbidden'}})
  assert.equal(cross.status(),403)
  assert.equal((await db.user.findUnique({where:{id:owner.id}})).name,'Synthetic renamed')
  assert.deepEqual(errors,[],'No React hydration/client or server errors')
  assert.equal((await context.request.post(origin+'/api/auth/logout',{headers:{Origin:origin}})).status(),200)
  assert.equal((await context.request.get(origin+'/api/auth/me')).status(),401)
  await context.close()
  console.log('FRAMEWORK_BROWSER_PASS actual password login, Secure cookies, authenticated pages, profile cookie refresh, tenant404, CSRF403, logout; artificial DB only')
}finally{
  await browser?.close();server?.kill()
  for(const id of orgs)await db.organization.delete({where:{id}})
  await db.$disconnect()
}

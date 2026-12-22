import {readFileSync,readdirSync} from 'node:fs'
import {activate} from './stripe-activation-qa.mjs'
import assert from 'node:assert/strict'
import {randomUUID,randomBytes} from 'node:crypto'
import {spawn} from 'node:child_process'
import {PrismaClient} from '@prisma/client'
import bcrypt from 'bcryptjs'
import {chromium} from 'playwright'

const trial=process.argv.includes('--sandbox')
if(trial){
  assert.ok(!process.env.CI && !process.env.VERCEL && !process.env.STRIPE_LEGACY_LINK)
  assert.ok(!readdirSync('.').some(p=>/^\.env(?:$|\.(?:production|local)(?:\.|$))/.test(p)))
  for(const [name,pattern] of Object.entries({
    STRIPE_FIXTURE_PRICE:/^price_[a-zA-Z0-9]+$/,STRIPE_FIXTURE_CUSTOMER:/^cus_[a-zA-Z0-9]+$/,
    STRIPE_FIXTURE_API_KEY:/^rk_test_[A-Za-z0-9]+$/,STRIPE_FIXTURE_SECRET:/^whsec_[A-Za-z0-9]{16,}$/
  }))assert.ok(pattern.test(process.env[name]||''),'Missing or invalid '+name)
}
const target=new URL(process.env.LEAD_ASSIGNMENT_QA_URL||'about:blank')
assert.equal(target.protocol,'postgresql:');assert.equal(target.hostname,'127.0.0.1');assert.ok(target.port&&target.port!=='5432');assert.equal(target.pathname,'/lead_assignment_qa');assert.equal(target.search+target.hash,'')
const db=new PrismaClient({datasourceUrl:target.href}),origin='http://127.0.0.1:3119',orgs=[]
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|windir|temp|tmp|localappdata|userprofile|home)$/i.test(k)))
Object.assign(env,{NODE_ENV:'production',DATABASE_URL:target.href,JWT_SECRET:'synthetic-framework-'+randomBytes(48).toString('base64url'),NEXT_TELEMETRY_DISABLED:'1'})
let server,browser
try{
  const [a,b]=await Promise.all([0,1].map(()=>db.organization.create({data:{name:'Synthetic framework upgrade',slug:'framework-'+randomUUID()}})))
  orgs.push(a.id,b.id)
  const password=randomBytes(24).toString('base64url'),owner=await db.user.create({data:{organizationId:a.id,name:'Synthetic owner',email:randomUUID()+'@example.test',password:await bcrypt.hash(password,10),role:'owner'}})
  const foreign=await db.client.create({data:{organizationId:b.id,firstName:'Synthetic',lastName:'Foreign'}})
  const testAdmin=await db.user.create({data:{organizationId:a.id,name:'Synthetic admin',role:'admin',email:randomUUID()+'@example.test',password:owner.password}})
  await db.organization.update({where:{id:a.id},data:{plan:'free'}})
  Object.assign(env,{STRIPE_FIXTURE_MODE:'isolated-local',STRIPE_FIXTURE_ORG:a.id,STRIPE_FIXTURE_ORDER:randomBytes(16).toString('hex'),
    STRIPE_FIXTURE_GATEWAY:'loopback',STRIPE_FIXTURE_CUSTOMER:'cus_Isolated',STRIPE_FIXTURE_PRICE:'price_SyntheticA',
    STRIPE_FIXTURE_SECRET:'whsec_'+randomBytes(32).toString('hex'),STRIPE_FIXTURE_LINK:'https://buy.stripe.com/test_6oU3cu76mbpqeoibXoenS00'})
  if(process.env.STRIPE_LEGACY_LINK==='1') delete env.STRIPE_FIXTURE_GATEWAY
  if(trial){
    delete env.STRIPE_FIXTURE_LINK
    env.STRIPE_FIXTURE_GATEWAY='stripe-test'
    for(const k of ['STRIPE_FIXTURE_PRICE','STRIPE_FIXTURE_CUSTOMER','STRIPE_FIXTURE_API_KEY','STRIPE_FIXTURE_SECRET']){
      env[k]=process.env[k]
      delete process.env[k]
    }
    const ddl=readFileSync('tests/stripe-orders-fixture.sql','utf8')
    await db.$executeRawUnsafe(ddl.slice(0,ddl.indexOf('CREATE TABLE')))
    await db.$executeRawUnsafe(ddl.slice(ddl.indexOf('CREATE TABLE')))
  }
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3119'],{env,stdio:'ignore',windowsHide:true})
  let ready=false
  for(let n=0;n<100;n++){try{if((await fetch(origin+'/login')).status===200){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,200))}
  assert.ok(ready,'Production build must start without Production configuration')
  browser=await chromium.launch({headless:!trial})
  const context=await browser.newContext(),page=await context.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{if(r.status()>=500)errors.push('HTTP'+r.status()+' '+new URL(r.url()).pathname)})
  await page.goto(origin+'/login')
  await page.locator('input[type="email"]').fill(owner.email)
  await page.locator('input[type="password"]').fill(password)
  await page.locator('button[type="submit"]').click()
  await page.waitForURL('**/dashboard')
  const qa=await browser.newContext()
  try {
    const pay=await qa.newPage()
    assert.equal((await qa.request.post(origin+'/api/auth/login',{headers:{Origin:origin},data:{email:testAdmin.email,password}})).status(),200)
    if(trial){
      const read=async id=>db.organization.findUniqueOrThrow({where:{id}})
      const control=await read(b.id)
      await pay.goto(origin+'/settings/billing')
      const checkout=pay.getByTestId('stripe-sandbox')
      await checkout.waitFor()
      assert.equal((await read(a.id)).plan,'free')
      await checkout.click({noWaitAfter:true})
      await pay.waitForURL('https://checkout.stripe.com/**',{timeout:30000})
      assert.equal((await read(a.id)).plan,'free')
      console.log('Complete only the displayed Stripe TEST Checkout, 10 PLN monthly, with synthetic details. Waiting up to 10 minutes.')
      await pay.waitForURL(origin+'/settings/billing?checkout=returned',{timeout:600000})
      for(let i=0;i<60 && (await read(a.id)).plan==='free';i++)await new Promise(r=>setTimeout(r,1000))
      const row=await read(a.id)
      assert.ok(row.plan==='starter' && row.billingProvider==='stripe' && row.billingStatus==='active' &&
        row.billingCustomerId===env.STRIPE_FIXTURE_CUSTOMER && row.billingPriceId===env.STRIPE_FIXTURE_PRICE &&
        row.billingSubscriptionId?.startsWith('sub_') && row.currentPeriodEndsAt>Date.now())
      assert.deepEqual(await read(b.id),control)
      await pay.reload()
      assert.equal(await checkout.count(),0)
      assert.ok((await pay.locator('body').innerText()).includes('Starter'))
      console.log('SANDBOX_ACTIVE verified matching subscription, paid period, billing UI and control organization')
    } else if(env.STRIPE_FIXTURE_GATEWAY) await activate({db,env,qa,pay,origin,a,b,other:context})
    else {
    let targetUrl
    await qa.route('https://buy.stripe.com/**',async route=>{
      targetUrl=new URL(route.request().url())
      assert.equal(route.request().headers().referer,undefined)
      await route.fulfill({status:200,body:'QA boundary only'})
    })
    await pay.goto(origin+'/settings/billing')
    await pay.getByTestId('stripe-sandbox').click({timeout:8000})
    await pay.waitForURL('https://buy.stripe.com/**',{timeout:8000})
    assert.equal(targetUrl.href,env.STRIPE_FIXTURE_LINK+'?client_reference_id='+env.STRIPE_FIXTURE_ORDER)
    await pay.goto(origin+'/settings/billing?checkout=returned')
    assert.equal((await db.organization.findUniqueOrThrow({where:{id:a.id}})).plan,'free')
    }
    if(!trial)await db.user.update({where:{id:testAdmin.id},data:{restrictedAccess:true}})
    await pay.reload()
    assert.equal(await pay.getByTestId('stripe-sandbox').count(),0)
    await page.goto(origin+'/settings/billing')
    assert.equal(await page.getByTestId('stripe-sandbox').count(),0)

  } finally {await qa.close()}
  if(trial)await context.close()
  else {
  const me=await context.request.get(origin+'/api/auth/me');assert.equal(me.status(),200)
  const cookies=await context.cookies(),cookie=cookies.find(x=>x.name==='auth-token')
  assert.ok(cookie?.httpOnly);assert.ok(cookie?.secure);assert.equal(cookie.sameSite,'Lax')
  for(const path of ['/leads','/clients','/cases','/tasks','/settings/users']){
    const r=await page.goto(origin+path);assert.equal(r.status(),200,path)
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
  }
}catch(error){
  if(trial)throw new Error('Sandbox incomplete. Check the existing order and Stripe delivery before retrying. Do not replay payment.')
  throw error
}finally{
  await browser?.close();server?.kill()
  if(!trial)for(const id of orgs)await db.organization.delete({where:{id}})
  await db.$disconnect()
}

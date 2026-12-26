// Use a disposable loopback database and the built CRM, with all provider traffic intercepted.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { canManageConnections } from '../src/lib/mcp/connectionSettings.ts'

const target = new URL(process.env.AI_SETTINGS_QA_URL || 'about:blank')
assert.equal(target.hostname, '127.0.0.1')
assert.equal(target.pathname, '/ai_settings_qa')
assert.equal(target.username, 'synthetic')
assert.equal(target.protocol, 'postgresql:')
assert.ok(Number(target.port) > 1024 && target.port !== '5432' && !target.search && !target.hash)
const db = new PrismaClient({datasourceUrl:target.href})
const base = 'http://127.0.0.1:35448'
const pagePath = '/settings/ai-connections'
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(path|systemroot|windir|temp|tmp|localappdata|userprofile|home)$/i.test(key)))
const orgs = []
let server, browser
try {
  for (const name of ['Synthetic pilot','Separate synthetic']) {
    orgs.push((await db.organization.create({data:{name,slug:randomUUID()}})).id)
  }
  const password=randomBytes(28).toString('hex')
  const hash=await bcrypt.hash(password,10)
  const create=(organizationId,role='admin')=>db.user.create({data:{organizationId,role,
    password:hash,email:randomUUID()+'@example.test',name:'Synthetic tester'}})
  const admin=await create(orgs[0]), sibling=await create(orgs[0]), foreign=await create(orgs[1])
  const employee=await create(orgs[0],'employee'), demo=await create(orgs[0])
  const pin={id:admin.id,organizationId:orgs[0]}
  const config={enabled:true,pilot:'TestRezidents',pin}
  const marker=randomBytes(24).toString('hex')
  const flags={MCP_BRIDGE_ENABLED:'true',BRIDGE_CONFIG:JSON.stringify({config,currentManagement:true,signing:marker})}
  const actor={...pin,role:'admin'}
  delete process.env.BRIDGE_CONFIG
  delete process.env.MCP_BRIDGE_ENABLED
  assert.equal(canManageConnections(actor),false)
  Object.assign(process.env,flags)
  assert.equal(canManageConnections(actor),true)
  for(const patch of [{role:'owner'},{role:'employee'},{restrictedAccess:true},{sessionMode:'conference_demo'},
    {sharedDemo:true},{organizationId:orgs[1]},{id:sibling.id}])assert.equal(canManageConnections({...actor,...patch}),false)
  for(const value of ['{',JSON.stringify({config}),JSON.stringify({currentManagement:true,config:{...config,pilot:'other'}})]){
    process.env.BRIDGE_CONFIG=value
    assert.equal(canManageConnections(actor),false)
  }
  Object.assign(env,flags,{NODE_ENV:'production',DATABASE_URL:target.href,JWT_SECRET:randomBytes(48).toString('hex'),
    NEXT_TELEMETRY_DISABLED:'1',SHARED_DEMO_BINDING:orgs[0]+':'+demo.id})
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','35448'],
    {env,stdio:'ignore',windowsHide:true})
  let ready=false
  for(let n=0;n<160&&!ready;n++){
    assert.equal(server.exitCode,null)
    try { ready=(await fetch(base+'/login')).ok }catch{}
    if(!ready)await pause(250)
  }
  assert.ok(ready)
  browser=await chromium.launch({headless:true})
  async function session(person) {
    const context=await browser.newContext()
    const result=await context.request.post(base+'/api/auth/login',{headers:{Origin:base},data:{email:person.email,password}})
    assert.equal(result.status(),200)
    return context
  }
  for(const person of [sibling,employee,foreign,demo]){
    const context=await session(person)
    const result=await context.request.get(base+pagePath,{maxRedirects:0})
    assert.equal(result.status(),307)
    assert.equal(new URL(result.headers().location,base).pathname,person===demo?'/dashboard':'/settings')
    assert.ok(!(await (await context.request.get(base+'/settings')).text()).includes(pagePath))
    await context.close()
  }
  console.log('SETTINGS_DENY_PASS admin sibling, employee, tenant, shared login, flags')
  const context=await session(admin)
  const page=await context.newPage()
  const errors=[]
  page.on('pageerror',error=>errors.push(error.name))
  let reply,requests=0
  await context.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin!==base)return route.fulfill({status:200,body:'Synthetic provider only'})
    if(url.pathname!=='/bridge')return route.continue()
    assert.equal(route.request().method(),'GET')
    if(url.searchParams.has('manage'))return route.fulfill({status:200,body:'Synthetic management only'})
    assert.equal(url.search,'?status=1')
    requests++
    return route.fulfill(typeof reply==='number'?{status:reply,body:''}:{json:reply})
  })
  const titles={ru:'Подключения ChatGPT и Claude',uk:'Підключення ChatGPT і Claude',pl:'Połączenia ChatGPT i Claude'}
  for(const width of [1440,390])for(const lang of Object.keys(titles)){
    await page.setViewportSize({width,height:844})
    await page.goto(base+'/settings')
    await page.evaluate(lang=>{localStorage.setItem('rezi_lang',lang)},lang)
    await page.reload()
    const link=page.locator('a[href="'+pagePath+'"]')
    await link.getByText(titles[lang]).waitFor()
    reply={chatgpt:'disconnected',claude:'reports'}
    await link.click()
    await page.waitForURL(base+pagePath)
    await page.getByRole('heading',{name:titles[lang]}).waitFor()
    const panel=page.locator('section[aria-labelledby="connections-title"]')
    const row=(name,state)=>panel.getByRole('article',{name}).locator('[data-state="'+state+'"]').waitFor()
    await row('ChatGPT','disconnected')
    await row('Claude','reports')
    assert.equal(await panel.locator('article li').count(),6)
    assert.equal((await page.content()).includes(marker),false)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    const cards=await panel.locator('article').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().top))
    assert.equal(cards[0]===cards[1],width===1440)
    const revoke=panel.locator('a[href^="/bridge?manage"]')
    assert.equal(await revoke.getAttribute('href'),'/bridge?manage=1'+({ru:'',uk:'&lang=ua',pl:'&lang=pl'}[lang]))
    const refresh=panel.getByRole('button')
    for(const [name,host] of [['ChatGPT','chatgpt.com'],['Claude','claude.ai']]){
      const [popup]=await Promise.all([context.waitForEvent('page'),panel.getByRole('article',{name}).getByRole('link').click()])
      await popup.waitForURL('https://'+host+'/**')
      await popup.close()
      await row('ChatGPT','disconnected')
    }
    reply={chatgpt:'current',claude:'reports'}
    await refresh.click()
    await row('ChatGPT','current')
    await row('Claude','reports')
    const [popup]=await Promise.all([context.waitForEvent('page'),revoke.click()])
    await popup.waitForURL(base+await revoke.getAttribute('href'))
    await popup.close()
    reply={chatgpt:'current',claude:'disconnected'}
    await refresh.click()
    await row('ChatGPT','current')
    await row('Claude','disconnected')
    reply=503
    await refresh.click()
    await row('Claude','unknown')
    reply={chatgpt:'current',claude:'untrusted'}
    await refresh.click()
    await row('ChatGPT','unknown')
    reply=403
    await refresh.click()
    await panel.getByRole('alert').waitFor()
    assert.equal(await panel.locator('article').count(),0)
    console.log('SETTINGS_BROWSER_PASS',width,lang)
  }
  assert.deepEqual(errors,[])
  assert.ok(requests>=36)
}finally{
  await browser?.close()
  if(server&&server.exitCode===null){const exited=once(server,'exit');server.kill();await exited}
  await db.$disconnect()
  // The runner owns and discards the entire scratch database.
}

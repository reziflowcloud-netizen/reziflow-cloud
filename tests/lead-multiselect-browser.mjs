import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { PrismaClient } from '@prisma/client'
import { chromium } from 'playwright'
import { SignJWT } from 'jose'

const origin = process.env.LEAD_FILTER_QA_ORIGIN || 'http://127.0.0.1:3118'
const dbUrl = new URL(process.env.LEAD_FILTER_QA_URL || '')
assert.equal(new URL(origin).hostname, '127.0.0.1')
assert.equal(dbUrl.hostname, '127.0.0.1')
assert.ok(['/notifications_qa','/lead_assignment_qa'].includes(dbUrl.pathname))
assert.ok(process.env.JWT_SECRET?.startsWith('synthetic-'))
const db = new PrismaClient({ datasourceUrl: dbUrl.href })
const orgs = []; let browser
await mkdir('.qa/multiselect', { recursive: true })
try {
  const org = await db.organization.create({ data: { name: 'Synthetic filters', slug: `filter-qa-${randomUUID()}`, settings: { staffScopeFilterEnabled: true } } }); orgs.push(org.id)
  const foreign = await db.organization.create({ data: { name: 'Synthetic foreign', slug: `filter-qa-${randomUUID()}` } }); orgs.push(foreign.id)
  const makeUser = (role, restrictedAccess) => db.user.create({ data: { organizationId: org.id, name: `QA ${role}`, email: `${randomUUID()}@example.test`, password: 'no-login', role, restrictedAccess } })
  const owner = await makeUser('owner',false), restricted = await makeUser('employee',true)
  const a = await db.employee.create({ data: { organizationId: org.id, userId: owner.id, name: 'QA Staff A' } })
  const b = await db.employee.create({ data: { organizationId: org.id, userId: restricted.id, name: 'QA Staff B' } })
  await db.leadStatus.createMany({ data: [
    {organizationId:org.id,name:'QA Open',order:0,requireReason:true,reasons:['QA Reason']},
    {organizationId:org.id,name:'QA Won',order:1}, {organizationId:org.id,name:'QA Lost',order:2},
  ] })
  const leads = []
  for (const [i,status,source,employeeId,assignedToId,interest,urgency] of [
    [0,'QA Open','manual',a.id,owner.id,'QA Service A','hot'],
    [1,'QA Won','website',b.id,restricted.id,'QA Service B','warm'],
    [2,'QA Lost','manual',b.id,restricted.id,'QA Service B','cold'],
  ]) leads.push(await db.lead.create({ data: { organizationId:org.id,fullName:`QA Lead ${i}`,status,source,employeeId,assignedToId,serviceInterest:interest,urgency,statusReason:i===0?'QA Reason':null } }))
  await db.lead.create({ data: { organizationId: foreign.id,fullName:'MUST NOT APPEAR',status:'QA Open' } })
  const token = user => new SignJWT({ id:user.id,organizationId:org.id,role:user.role,name:user.name,restrictedAccess:user.restrictedAccess,sessionVersion:0 }).setProtectedHeader({alg:'HS256'}).setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(process.env.JWT_SECRET))
  browser = await chromium.launch({ headless:true })
  const context = await browser.newContext({ viewport:{width:1440,height:1000} })
  await context.addCookies([{ name:'auth-token',value:await token(owner),url:origin }])
  const page = await context.newPage(); const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  page.on('response',response=>{if(response.status()>=500)errors.push(`HTTP ${response.status()} ${new URL(response.url()).pathname}`)})
  await page.goto(origin+'/leads'); await page.getByText('QA Lead 0',{exact:true}).filter({visible:true}).waitFor()
  const statusControl = page.locator('.lead-filter-status')
  await statusControl.getByRole('button').first().click()
  await statusControl.getByLabel('QA Open',{exact:true}).check()
  await statusControl.getByLabel('QA Won',{exact:true}).check()
  assert.equal(await statusControl.locator('input:checked').count(),2)
  await statusControl.press('Escape')
  await page.waitForURL(url=>url.searchParams.getAll('status').length===2)
  assert.equal(await page.locator('.lead-status-card button[aria-pressed="true"]').count(),2)
  await page.locator('.lead-status-card').filter({hasText:'QA Open'}).getByRole('button').first().click()
  await page.waitForURL(url=>url.searchParams.getAll('status').length===1)
  await statusControl.getByRole('button').first().click()
  assert.equal(await statusControl.getByLabel('QA Open',{exact:true}).isChecked(),false)
  await statusControl.getByLabel('QA Open',{exact:true}).check(); await statusControl.press('Escape')
  await statusControl.getByRole('button').first().click()
  await statusControl.getByRole('button',{name:'Сбросить',exact:true}).click()
  assert.equal(await statusControl.locator('input:checked').count(),0)
  await statusControl.getByLabel('QA Open',{exact:true}).check()
  await statusControl.getByLabel('QA Won',{exact:true}).check(); await statusControl.press('Escape')
  await page.getByRole('button',{name:/^Без причины/}).filter({visible:true}).click()
  await page.getByText('QA Lead 1',{exact:true}).filter({visible:true}).waitFor()
  assert.equal(await page.getByText('QA Lead 0',{exact:true}).filter({visible:true}).count(),0)
  await page.getByRole('button',{name:/^Без причины/}).filter({visible:true}).click()
  await page.getByText('QA Lead 0',{exact:true}).filter({visible:true}).waitFor()
  for (const [key,labels] of [['source',['Вручную','Сайт']],['interest',['QA Service A','QA Service B']],['responsible',['QA Staff A','QA Staff B']]]) {
    const control=page.locator(`.lead-filter-${key}`); await control.getByRole('button').first().click()
    // Source labels come from the actual localized options, including fallback sources.
    if(key==='source') for(const label of labels)await control.getByLabel(label,{exact:true}).check()
    else for(const label of labels)await control.getByLabel(label,{exact:true}).check()
    await control.press('Escape')
  }
  const temp=page.locator('.lead-filter-temperature'); await temp.getByRole('button').first().click(); await temp.getByRole('checkbox').nth(1).check(); await temp.getByRole('checkbox').nth(2).check(); await temp.press('Escape')
  const selectedUrl=page.url()
  for(const key of ['status','source','interest','responsible','temperature'])assert.equal(new URL(selectedUrl).searchParams.getAll(key).length,2)
  await page.getByRole('button',{name:'Борд',exact:true}).click()
  await page.waitForURL(url=>url.searchParams.get('view')==='board')
  for(const key of ['status','source','interest','responsible','temperature'])assert.equal(new URL(page.url()).searchParams.getAll(key).length,2)
  await page.getByRole('button',{name:'Таблица',exact:true}).click()
  await page.getByText('QA Lead 0',{exact:true}).filter({visible:true}).waitFor()
  await page.getByText('QA Lead 1',{exact:true}).filter({visible:true}).waitFor()
  assert.equal(await page.getByText('QA Lead 2',{exact:true}).filter({visible:true}).count(),0)
  // Use the real row click, canonical backTo link and detail back button.
  const listUrl=page.url()
  await page.getByText('QA Lead 0',{exact:true}).filter({visible:true}).click()
  await page.waitForURL(url=>url.pathname===`/leads/${leads[0].id}`)
  assert.equal(new URL(page.url()).searchParams.get('backTo'),new URL(listUrl).pathname+new URL(listUrl).search)
  await page.getByRole('button',{name:'←',exact:true}).filter({visible:true}).click()
  await page.waitForURL(url=>url.pathname==='/leads')
  await statusControl.getByRole('button').first().waitFor()
  for(const key of ['status','source','interest','responsible','temperature'])assert.equal(new URL(page.url()).searchParams.getAll(key).length,2)
  // Legacy links still hydrate single selections.
  await page.goto(origin+'/leads?status=QA%20Open&source=manual')
  await page.waitForFunction(()=>document.querySelector('.lead-filter-status button')?.textContent.includes('(1)'))
  await statusControl.getByRole('button').first().click()
  await statusControl.getByLabel('QA Won',{exact:true}).check(); await statusControl.press('Escape')
  const matrix=[]
  for(const width of [1440,1024,769,390,414,430])for(const theme of ['light','dark','slate'])for(const lang of ['ru','uk','pl']){
    await page.setViewportSize({width,height:1000})
    await page.evaluate(({theme,lang})=>{localStorage.setItem('rezi_theme',theme);localStorage.setItem('rezi_lang',lang);document.documentElement.setAttribute('data-theme',theme);window.dispatchEvent(new CustomEvent('langchange',{detail:lang}))},{theme,lang})
    if(width<=768){
      await page.getByRole('button',{name:/^(Фильтры|Фільтри|Filtry)/}).click()
      const dialog=page.getByRole('dialog'); await dialog.waitFor()
      await dialog.getByRole('button',{name:/^(Все статусы|Усі статуси|Wszystkie statusy)$/}).click()
      assert.equal(await dialog.getByLabel('QA Open',{exact:true}).isChecked(),true)
      await dialog.getByLabel('QA Won',{exact:true}).uncheck()
      await dialog.getByLabel('QA Won',{exact:true}).check()
      if(lang==='pl')await page.screenshot({path:`.qa/multiselect/${width}-${theme}-${lang}.png`})
      await dialog.getByRole('button',{name:/^(Показать|Показати|Pokaż)/}).click()
    }else{
      await statusControl.getByRole('button').first().click()
      assert.equal(await statusControl.getByLabel('QA Open',{exact:true}).isChecked(),true)
      if(lang==='pl')await page.screenshot({path:`.qa/multiselect/${width}-${theme}-${lang}.png`})
      await statusControl.press('Escape')
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`overflow ${width}/${theme}/${lang}`)
    matrix.push(`${width}/${theme}/${lang}`)
  }
  // Real scoped API: repeated status/source keys keep tenant/access predicates.
  const feed=await (await context.request.get(origin+'/api/leads?view=list&staffScope=all&status=QA%20Open&status=QA%20Won')).json()
  assert.deepEqual(new Set(feed.map(row=>row.id)),new Set(leads.slice(0,2).map(row=>row.id)))
  await context.addCookies([{name:'auth-token',value:await token(restricted),url:origin}])
  const own=await context.request.get(origin+'/api/leads?view=list&staffScope=mine&status=QA%20Open&status=QA%20Won&source=website&source=manual')
  assert.equal(own.status(),200); assert.deepEqual((await own.json()).map(row=>row.id),[leads[1].id])
  const forbidden=await context.request.get(origin+'/api/leads?view=list&staffScope=all&status=QA%20Open&status=QA%20Won')
  assert.equal(forbidden.status(),403)
  await page.goto(`${origin}/leads?responsible=${a.id}&responsible=${b.id}`)
  await page.getByText('QA Lead 1',{exact:true}).filter({visible:true}).waitFor()
  await page.getByText('QA Lead 2',{exact:true}).filter({visible:true}).waitFor()
  assert.equal(await page.getByText('QA Lead 0',{exact:true}).filter({visible:true}).count(),0)
  assert.equal(await page.getByText('MUST NOT APPEAR',{exact:true}).filter({visible:true}).count(),0)
  // Real browser -> HTTP -> PostgreSQL after the actual "select all found"
  // control. More than one page is required for this workflow.
  await context.addCookies([{name:'auth-token',value:await token(owner),url:origin}])
  await page.setViewportSize({width:1440,height:1000})
  await page.evaluate(()=>{localStorage.setItem('rezi_lang','ru');window.dispatchEvent(new CustomEvent('langchange',{detail:'ru'}))})
  const bulkIds=Array.from({length:53},(_,i)=>'multi-'+randomUUID())
  const bulkData=bulkIds.map((id,i)=>({id,organizationId:org.id,fullName:`QA Bulk ${i}`,status:i%2?'QA Won':'QA Open',source:i%2?'website':'manual',serviceInterest:i%2?'QA Bulk B':'QA Bulk A',urgency:i%2?'warm':'hot',employeeId:i%2?b.id:a.id,assignedToId:i%2?restricted.id:owner.id}))
  await db.lead.createMany({data:bulkData})
  const params=new URLSearchParams()
  for(const [key,values] of Object.entries({status:['QA Open','QA Won'],source:['manual','website'],interest:['QA Bulk A','QA Bulk B'],temperature:['hot','warm'],responsible:[String(a.id),String(b.id)]}))for(const value of values)params.append(key,value)
  const bulkRun=async(action,choice)=>{
    await page.goto(origin+'/leads?'+params)
    await page.locator('.lead-table tbody tr').filter({hasText:'QA Bulk 0'}).waitFor()
    await page.locator('.lead-table thead input[type=checkbox]').check()
    await page.getByRole('button',{name:'Выбрать все 53 найденных лидов?',exact:true}).click()
    await page.locator('.lead-table tbody tr').filter({hasText:/QA Bulk 0\b/}).locator('input[type=checkbox]').uncheck()
    await page.getByRole('button',{name:/^Действия/}).filter({visible:true}).click()
    await page.getByRole('menuitem',{name:action}).click()
    const dialog=page.getByRole('dialog',{name:'Действия'})
    await dialog.locator('.bulk-choice-list button').filter({hasText:choice}).click()
    const responsePromise=page.waitForResponse(response=>response.url().endsWith('/api/leads/bulk')&&response.request().method()==='POST')
    await dialog.getByRole('button',{name:'Подтвердить',exact:true}).click()
    const response=await responsePromise; assert.equal(response.status(),200,await response.text())
    const body=response.request().postDataJSON(); assert.equal(body.selection.records.length,52)
    assert.ok(!body.selection.records.some(row=>row.id===bulkIds[0]))
    for(const key of ['status','source','interest','temperature','responsible'])assert.equal(body.selection.filters[key].length,2)
    await dialog.waitFor({state:'hidden'})
  }
  await bulkRun(/Изменить статус/,'QA Lost')
  assert.equal(await db.lead.count({where:{id:{in:bulkIds},status:'QA Lost'}}),52)
  assert.equal((await db.lead.findUnique({where:{id:bulkIds[0]}})).status,'QA Open')
  for(let i=0;i<bulkIds.length;i++)await db.lead.update({where:{id:bulkIds[i]},data:{status:bulkData[i].status}})
  await bulkRun(/Назначить ответственного/,'QA Staff B')
  assert.equal(await db.lead.count({where:{id:{in:bulkIds.slice(1)},employeeId:b.id}}),52)
  assert.equal((await db.lead.findUnique({where:{id:bulkIds[0]}})).employeeId,a.id)
  assert.deepEqual(errors,[])
  await writeFile('.qa/multiselect/results.json',JSON.stringify({matrix,errors,checks:'checkbox/card sync, five selections, URL, table/board, detail/back, legacy URL, scoped API'},null,2))
  console.log(`PASS ${matrix.length} theme/language/viewport combinations; interaction, persistence, access and real HTTP bulk status/assignment after select-all-found with exclusion`)
} finally {
  await browser?.close()
  await db.lead.deleteMany({where:{organizationId:{in:orgs}}})
  await db.employee.deleteMany({where:{organizationId:{in:orgs}}})
  await db.user.deleteMany({where:{organizationId:{in:orgs}}})
  await db.organization.deleteMany({where:{id:{in:orgs}}})
  await db.$disconnect()
}

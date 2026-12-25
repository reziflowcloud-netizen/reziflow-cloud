import assert from 'node:assert/strict'
import {PrismaClient} from '@prisma/client'
import {createReader} from './reader.mjs'
import {randomBytes,randomUUID} from 'node:crypto'
import {seed} from './fixture.mjs'
import {query,authorize} from './engine.mjs'

const url=new URL(process.env.DATABASE_URL)
assert.equal(url.hostname,'127.0.0.1')
assert.equal(url.pathname,'/current_fixture')
assert.equal(url.username,'synthetic')
assert(!url.search&&!process.env.VERCEL)
const db=new PrismaClient()
try{
  const {principal:p,other,first,second,cases,payment,clients,leads,job,progress,foreign,foreignClient,foreignEmployee,foreignService}=await seed(db)
  const ask=async(input={},principal=p)=>{
    const data=await query(db,principal,{domain:'cases',...input})
    assert(!JSON.stringify(data).includes('PRIVATE_SENTINEL'))
    return data
  }
  const {total}=await ask()
  assert.deepEqual(total,{
    count:4,active:3,closed:1,signedContracts:2,contractValue:'2500.00',cost:'2300.00',paid:'1300.00',journalPaid:'1300.00',
    debt:'1100.00',debtors:2,overpayment:'100.00',receipts:'1300.00',payments:6,
    paidMismatchCases:0,withDocuments:2,documentsReady:1,
  })
  const crm=await db.case.findMany({where:{organizationId:p.organizationId,totalValue:{gt:0}},select:{totalValue:true,totalPaid:true}})
  assert.equal(Number(total.debt),crm.reduce((n,r)=>n+Math.max(0,r.totalValue-r.totalPaid),0))
  const ranked=await ask({balance:'debt',groupBy:'employee'})
  assert.deepEqual(ranked.groups.map(g=>[g.key,g.debt]),[['employee:'+second.id,'700.00'],['employee:'+first.id,'400.00']])
  const winner=await ask({staff:ranked.groups[0].key,balance:'debt'})
  assert.equal(winner.records.length,1)
  assert(winner.records[0].url.endsWith('/cases/'+cases[2].id))
  assert.equal((await ask({staff:'mine'})).total.count,2)
  assert.equal((await ask({staff:'unassigned'})).total.count,1)
  assert.equal((await ask({service:'service:'+job.id})).total.debt,'400.00')
  assert.equal((await ask({status:'status:'+progress.id})).total.count,2)
  assert.equal((await ask({documents:'present'})).total.count,2)
  assert.equal((await ask({documents:'ready'})).total.count,1)
  assert.equal((await ask({contractSigned:true})).total.contractValue,'1700.00')
  assert.equal((await ask({date:'contract'})).state,'date_unavailable')
  for(const [lang,label] of [['ru','В работе'],['ua','У роботі'],['pl','W toku']]){
    const stage=await ask({lang,groupBy:'stage'})
    assert.equal(stage.groups.find(g=>g.label===label).count,2)
  }
  const nov=await ask({month:'2026-11',date:'payment',groupBy:'service'})
  assert.equal(nov.total.receipts,'700.00')
  assert.equal(nov.total.paidMismatchCases,0)
  assert.equal(nov.total.payments,4)
  assert.equal(nov.total.cost,'2300.00')
  assert.equal(nov.period.from,'2026-10-31T23:00:00.000Z')
  assert.equal(nov.period.toExclusive,'2026-11-30T23:00:00.000Z')
  assert.equal((await ask({month:'2026-10',date:'payment'})).total.receipts,'100.00')
  assert.equal((await ask({month:'2026-12',date:'payment'})).total.receipts,'500.00')
  assert.equal((await ask({month:'2026-03'})).period.toExclusive,'2026-03-31T22:00:00.000Z')
  assert.equal((await ask({month:'2026-11',date:'legalStayDeadline'})).total.count,1)
  assert.equal((await ask({month:'2000-01'})).state,'no_matching_records')
  assert.equal((await ask({staff:'unassigned'})).total.debt,'0.00')
  assert.equal((await ask({},other)).total.debt,'9000.00')
  await db.payment.update({where:payment,data:{amount:300.01}})
  const changed=await ask({month:'2026-11',date:'payment'})
  assert.equal(changed.total.receipts,'700.01')
  assert.equal(changed.total.paidMismatchCases,1)
  assert.equal(changed.total.paid,'1300.00')
  assert.equal(changed.total.journalPaid,'1300.01')
  const mismatch=changed.records.filter(r=>r.paidMismatch)
  assert.equal(mismatch.length,1)
  assert.equal(Math.round((Number(mismatch[0].journalPaid)-Number(mismatch[0].paid))*100),1)
  const over=await ask({balance:'overpayment'})
  assert.equal(over.total.overpayment,'100.00')
  assert.equal(over.total.debt,'0.00')
  const empty=await ask({month:'2099-12'})
  for(const field of ['paid','journalPaid','receipts','overpayment','debt'])assert.equal(empty.total[field],'0.00')
  // Two opposite discrepancies must not disappear when summed.
  await db.case.update({where:cases[1],data:{totalPaid:600.01}})
  const offsetting=await ask()
  assert.equal(offsetting.total.paid,offsetting.total.journalPaid)
  assert.equal(offsetting.total.paidMismatchCases,2)
  assert.equal(offsetting.records.filter(r=>r.paidMismatch).length,2)
  assert.ok(offsetting.records.some(r=>r.paid==='0.00'&&r.journalPaid==='0.00'&&!r.paidMismatch))
  await db.case.update({where:cases[1],data:{totalPaid:600}})
  console.log('CURRENT_CARD_VS_JOURNAL_PASS')
  console.log('CURRENT_GROSZ_WARSAW_SCOPE_PASS')

  const bySource=await ask({domain:'leads',converted:true,groupBy:'source'})
  assert.deepEqual(bySource.groups.map(g=>g.key).sort(),['facebook_lead_ads','instagram_lead_ads','meta_lead_ads_unknown'])
  assert.equal(bySource.total.linkedCases,4)
  assert.equal((await ask({domain:'leads'})).total.conversionRate,0.75)
  assert.equal((await ask({domain:'leads',staff:'mine'})).total.count,1)
  assert.equal((await ask({domain:'leads',month:'2000-04'})).total.conversionRate,null)
  assert.deepEqual((await ask({domain:'tasks'})).total,{count:3,open:2,overdue:1,withoutDueDate:1})
  assert.equal((await ask({domain:'tasks',staff:'mine',taskState:'overdue'})).total.count,1)
  assert.equal((await ask({domain:'tasks',taskState:'done'})).total.overdue,0)
  console.log('CURRENT_LEADS_TASKS_PASS')
  for(const bad of [{organizationId:other.organizationId},{where:{}},{sql:'unsupported'},{staff:'employee:'+foreignEmployee.id},
    {service:'service:'+foreignService.id},{domain:'tasks',balance:'debt'},{month:'2026-13'},{domain:'leads',date:'payment'},
    {domain:'leads',groupBy:'service'},{domain:'cases',groupBy:'source'},{status:'done'}]){
    await assert.rejects(ask(bad))
  }
  await db.organization.update({where:{id:p.organizationId},data:{settings:{staffScopeFilterEnabled:false}}})
  await assert.rejects(ask({staff:'mine'}))
  await db.organization.update({where:{id:p.organizationId},data:{settings:{staffScopeFilterEnabled:true}}})
  await assert.rejects(authorize(db,{...p,sessionMode:'conference_demo'}))
  process.env.SHARED_DEMO_BINDING=p.organizationId+':'+p.id
  try{await assert.rejects(ask())}finally{delete process.env.SHARED_DEMO_BINDING}
  for(const data of [{role:'employee'},{restrictedAccess:true},{sessionVersion:1}]){
    await db.user.update({where:{id:p.id},data})
    await assert.rejects(ask())
    await db.user.update({where:{id:p.id},data:{role:'admin',sessionVersion:0,restrictedAccess:false}})
  }
  for(const [bad,restore] of [[{clientId:foreignClient.id},{clientId:clients[0].id}],
    [{serviceId:foreignService.id},{serviceId:job.id}],[{employeeId:foreignEmployee.id},{employeeId:first.id}],
    [{assignedToId:other.id},{assignedToId:second.userId}]]){
    await db.case.update({where:cases[0],data:bad})
    await assert.rejects(ask())
    await db.case.update({where:cases[0],data:restore})
  }
  const invalid=await db.caseChecklistItem.create({data:{caseId:foreign.id,name:'private',nameKey:'private'}})
  await db.caseDocument.updateMany({where:{caseId:cases[0].id},data:{checklistItemId:invalid.id}})
  await assert.rejects(ask())
  await db.caseDocument.updateMany({where:{caseId:cases[0].id},data:{checklistItemId:null}})
  await db.lead.update({where:leads[0],data:{convertedClientId:foreignClient.id}})
  await assert.rejects(ask({domain:'leads'}))
  await db.lead.update({where:leads[0],data:{convertedClientId:clients[0].id}})
  const organizationId=p.organizationId
  const service=await db.service.create({data:{organizationId,name:'Pobyt stały'},select:{id:true}})
  const prefix='z'+randomUUID()
  const id=i=>prefix+String(i).padStart(4,'0')
  await db.case.createMany({data:Array.from({length:1496},(_,i)=>({
    id:id(i),organizationId,clientId:clients[0].id,totalValue:10.01,totalPaid:2.99,
    ...(i>=1483&&{serviceId:service.id,employeeId:first.id}),
  }))})
  await db.lead.createMany({data:Array.from({length:896},(_,i)=>({
    id:id(i),organizationId,source:i>=890?'website':'manual',
  }))})
  assert.equal((await ask({domain:'leads',source:'website'})).total.count,6)
  assert.equal((await ask({domain:'leads',source:'other'})).total.count,1)
  const large=await ask({domain:'leads'})
  assert.equal(large.total.count,900)
  assert.equal(large.total.linkedCases,1500)
  const all=await ask()
  assert.equal(all.total.count,1500)
  assert.equal(all.total.debt,'11601.92')
  assert.equal(all.total.overpayment,'100.00')
  assert.equal((await ask({balance:'overpayment'})).total.count,1)
  const selectionKey=randomBytes(32),connection=randomUUID()
  let now=Date.now()
  const a=createReader(db,()=>now,{selectionKey}),b=createReader(db,()=>now,{selectionKey})
  const input={domain:'cases',lang:'pl',service:'service:'+service.id,groupBy:'employee'}
  const summary=await a(p,{action:'query',connection,input})
  assert.equal(summary.total.count,13)
  assert.equal(summary.total.debt,'91.26')
  const page=(fn,selection,handle=connection)=>fn(p,{action:'records',input:{selection},connection:handle})
  const one=await page(b,summary.selection),two=await page(a,one.next)
  assert.equal(two.next,null)
  assert.deepEqual([...one.records,...two.records].map(r=>r.url.split('/').pop()),Array.from({length:13},(_,i)=>id(1483+i)))
  assert.equal(one.records[0].serviceLabel,'Pobyt stały')
  assert.equal(one.records[0].employeeLabel,'Pracownik #'+first.id)
  assert.equal(one.records[0].employeeLabel,summary.groups[0].label)
  await assert.rejects(page(a,one.next,randomUUID()),/STALE_SELECTION/)
  await assert.rejects(page(b,summary.selection+'A'),/STALE_SELECTION/)
  await assert.rejects(page(createReader(db,()=>now,{selectionKey:randomBytes(32)}),one.next),/STALE_SELECTION/)
  await db.user.update({where:{id:p.id},data:{restrictedAccess:true}})
  await assert.rejects(page(b,summary.selection),/CRM_DETAIL_REFUSED/)
  await db.user.update({where:{id:p.id},data:{restrictedAccess:false}})
  now+=180001
  await assert.rejects(page(b,one.next),/STALE_SELECTION/)
  assert.equal((await b(p,{action:'query',connection,input})).total.count,13)
  console.log('CURRENT_REPLICAS_1500_CASES_900_LEADS_PASS')
  await db.lead.createMany({data:Array.from({length:9101},()=>({organizationId,source:'manual'}))})
  await assert.rejects(ask({domain:'leads'}),/NARROW_FILTERS/)
  assert.equal((await ask({domain:'leads',source:'website'})).total.count,6)
  console.log('CURRENT_DEMO_NESTED_LIMITS_PASS')
}finally{await db.$disconnect()}

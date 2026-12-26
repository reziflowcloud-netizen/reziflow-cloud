import {Prisma} from '@prisma/client'
import {caseStatusResolver,caseStatusLabel,isActiveCaseStatus} from '../src/lib/caseI18n.ts'
import {isMcpDemo} from '../src/lib/mcp/demoPolicy.ts'
import {warsawTimestamp,warsawDateTimeLocal} from '../src/lib/warsawDateTime.ts'
import {assertCurrentSource,staffScopeEnabled} from './source.mjs'
import {querySchema,resultSchema,maxRecords,source as sources} from './schema.mjs'
export {querySchema}

// Only on the CRM side. Inputs never carry a principal or a tenant.
const deny=()=>{throw Error('CRM_DETAIL_REFUSED')}
const bounded=(rows,max=500)=>{
  if(rows.length>max)throw Error('CRM_DETAIL_NARROW_FILTERS')
  return rows
}
const base='https://app.legalhubcrm.com/'
const cap={orderBy:{id:'asc'},take:501}
// Every batch belongs to the calling RepeatableRead transaction. Fail closed on
// exhaustion of the work budget; a partial set is never a successful answer.
async function scan(model,where,select,budget){
  const rows=[]
  for(;;){
    const take=Math.min(500,budget.left+1)
    const page=await model.findMany({where:rows.length?{...where,id:{gt:rows.at(-1).id}}:where,
      select:{...select,id:true},orderBy:{id:'asc'},take})
    budget.left-=page.length
    if(budget.left<0)throw Error('CRM_DETAIL_NARROW_FILTERS')
    rows.push(...page)
    if(page.length<take)return rows
  }
}
const money=n=>(n<0n?'-':'')+String((n<0n?-n:n)/100n)+'.'+String((n<0n?-n:n)%100n).padStart(2,'0')
function cents(amount){
  if(!Number.isFinite(amount)||Math.abs(amount)>9e12)deny()
  // CRM stores floats. Round each individual amount once, then use integer grosz.
  return BigInt(new Prisma.Decimal(String(amount)).times(100).toFixed(0,Prisma.Decimal.ROUND_HALF_UP))
}

export async function assertFixture(db){
  await assertCurrentSource(db)
}
async function check(db,p){
  if(!p||!Number.isSafeInteger(p.id)||p.id<1||typeof p.organizationId!=='string'||!p.organizationId||
    !Number.isSafeInteger(p.sessionVersion)||isMcpDemo(p))deny()
  // Admin-only subset of getDataAccessScope. Never fall back to a role in the token.
  const row=await db.user.findFirst({where:{id:p.id,organizationId:p.organizationId,role:'admin',
    restrictedAccess:false,sessionVersion:p.sessionVersion,organization:{is:{status:'active'}}},select:{id:true}})
  if(!row)deny()
}
export async function authorize(db,p,checkSource=assertFixture){
  await checkSource(db)
  await check(db,p)
  return true
}

const common=['domain','groupBy','lang','month','date','staff','status']
const domains={
  cases:{groups:['employee','service','status','stage'],fields:['service','active','documents','contractSigned','balance'],
    dates:{created:'createdAt',payment:'payment',contract:'contractDate',filing:'filingDate',
      decisionExpected:'predictedDecisionDate',legalStayDeadline:'legalStayDeadline',
      workContractEnd:'workContractEndDate',personalAppearance:'personalAppearDate',pickup:'cardPickupDate'}},
  leads:{groups:['employee','source','status'],fields:['converted','source'],
    dates:{created:'createdAt',conversion:'convertedAt',leadDeadline:'deadlineAt'}},
  tasks:{groups:['employee','status'],fields:['taskState'],dates:{created:'createdAt',due:'dueDate'}},
}
function normalized(raw){
  const q=querySchema.parse(raw)
  const {groups,fields,dates}=domains[q.domain]
  if(Object.keys(q).some(k=>!common.includes(k)&&!fields.includes(k))||
    (q.groupBy&&q.groupBy!=='none'&&!groups.includes(q.groupBy))||
    (q.date&&!Object.hasOwn(dates,q.date))||
    (q.status&&(q.domain==='tasks')===q.status.startsWith('status:'))||
    (q.taskState&&q.status))deny()
  return {lang:'ru',staff:'all',groupBy:'none',date:'created',...q}
}
function monthRange(q){
  if(!q.month)return null
  const [year,month]=q.month.split('-').map(Number)
  const next=new Date(Date.UTC(year,month,1)).toISOString().slice(0,7)
  const start=m=>new Date(warsawTimestamp(m+'-01T00:00:00'))
  return {gte:start(q.month),lt:start(next)}
}
const inRange=(d,range)=>!range||(d&&d>=range.gte&&d<range.lt)
const day=d=>d?warsawDateTimeLocal(d).slice(0,10):null
const ref=(kind,id)=>id==null?'unassigned':kind+':'+id
const langIndex=lang=>lang==='pl'?2:lang==='ru'?0:1
const labels={
  employee:['Сотрудник','Співробітник','Pracownik'],user:['Пользователь','Користувач','Użytkownik'],
  status:['Статус','Статус','Status'],service:['Услуга','Послуга','Usługa'],
  other:['Другое','Інше','Inne'],unassigned:['Не назначено','Не призначено','Nie przypisano'],
  open:['Открыто','Відкрито','Otwarte'],done:['Выполнено','Виконано','Wykonane'],
}
const approvedServices=new Map([
  ['Pobyt stały',['Постоянный ВНЖ','Постійне проживання','Pobyt stały']],
  ['Pobyt czasowy i praca',['Временный ВНЖ и работа','Тимчасове проживання та робота','Pobyt czasowy i praca']],
  ['Obywatelstwo polskie',['Гражданство Польши','Громадянство Польщі','Obywatelstwo polskie']],
  ['Pobyt czasowy',['Временный ВНЖ','Тимчасове проживання','Pobyt czasowy']],
  ['Zezwolenie na pracę',['Разрешение на работу','Дозвіл на роботу','Zezwolenie na pracę']],
])
const defaults=['Новый','В работе','Ожидание документов','Решение получено','Отказ','Архив']
function label(ctx,key){
  const [kind,id]=key.split(':')
  const lang=ctx.q.lang==='ua'?'uk':ctx.q.lang
  const i=langIndex(lang)
  if(kind==='status'&&ctx.q.domain==='cases'){
    const name=ctx.statuses.find(s=>s.id===Number(id))?.name
    const known=defaults.find(k=>['ru','uk','pl'].some(l=>caseStatusLabel(l,k)===name))
    if(known)return caseStatusLabel(lang,known)
  }
  if(kind==='service'){
    const known=approvedServices.get(ctx.services.get(Number(id))?.name)
    if(known)return known[i]
  }
  if(id==='other')return labels.other[i]
  return labels[kind]?labels[kind][i]+(id?' #'+id:''):key
}

// Mirror resolveStaffScope and applyCaseStaffScope without importing Next request state.
// A disabled staff selector must not silently turn a filtered question into "all".
async function staffContext(db,p,q){
  const organizationId=p.organizationId
  const employees=bounded(await db.employee.findMany({where:{organizationId},
    select:{id:true,userId:true,active:true},...cap}))
  const byUser=new Map(employees.filter(e=>e.userId!=null).map(e=>[e.userId,e]))
  const byId=new Map(employees.map(e=>[e.id,e]))
  let scope={}
  if(q.staff!=='all'&&q.staff!=='unassigned'){
    if(!await staffScopeEnabled(db,organizationId))deny()
    const worker=q.staff==='mine'?byUser.get(p.id):byId.get(Number(q.staff.split(':')[1]))
    if(!worker?.active)deny()
    scope=q.domain==='tasks'?{assignedToId:worker.userId??-1}
      :q.domain==='cases'&&worker.userId!=null
        ?{OR:[{employeeId:worker.id},{employeeId:null,assignedToId:worker.userId}]}
        :{employeeId:worker.id}
  }
  if(q.staff==='unassigned')scope=q.domain==='tasks'?{assignedToId:null}
    :q.domain==='leads'?{employeeId:null}:{employeeId:null,assignedToId:null}
  const statuses=q.domain==='tasks'?[]:bounded(await (q.domain==='cases'?db.caseStatus:db.leadStatus)
    .findMany({where:{organizationId},select:{id:true,name:true},...cap}))
  const resolve=q.domain==='cases'?caseStatusResolver(statuses):v=>v
  const statusOf=name=>q.domain==='tasks'?(name==='done'?'done':'open')
    :ref('status',statuses.find(s=>s.name===resolve(name))?.id??'other')
  if(q.status?.startsWith('status:')&&q.status!=='status:other'&&!statuses.some(s=>ref('status',s.id)===q.status))deny()
  const services=new Map()
  if(q.domain==='cases'&&q.service&&q.service!=='unassigned'){
    const id=Number(q.service.split(':')[1])
    if(!await db.service.findFirst({where:{id,organizationId},select:{id:true}}))deny()
    scope.serviceId=id
  }else if(q.service==='unassigned')scope.serviceId=null
  function person(row){
    if(row.assignedToId!=null&&row.assignedTo?.organizationId!==organizationId)deny()
    if(row.employeeId!=null&&!byId.has(row.employeeId))deny()
    if(row.employeeId!=null||q.domain==='leads')return ref('employee',row.employeeId)
    const linked=byUser.get(row.assignedToId)
    return linked?ref('employee',linked.id):ref('user',row.assignedToId)
  }
  return {q,organizationId,statusOf,statuses,services,person,scope,employees:byId}
}
const assignment={assignedToId:true,assignedTo:{select:{organizationId:true}}}
const nestedCase={id:true,clientId:true,client:{select:{organizationId:true}},serviceId:true,
  service:{select:{id:true,organizationId:true,name:true}},employeeId:true,...assignment}
function validateCase(ctx,c){
  if(c.client.organizationId!==ctx.organizationId||
    (c.serviceId!=null&&c.service?.organizationId!==ctx.organizationId))deny()
  if(c.service)ctx.services.set(c.service.id,c.service)
  return ctx.person(c)
}
async function cases(db,ctx){
  const {q,organizationId,scope,field,range}=ctx
  const filter={organizationId,...scope}
  if(q.contractSigned!=null)filter.contractSigned=q.contractSigned
  if(field==='payment'&&range)filter.payments={some:{date:range}}
  if(field!=='payment'&&range)filter[field]=range
  if(q.documents==='ready'||q.documents==='not_ready')filter.documentsReady=q.documents==='ready'
  if(q.documents==='present')filter.AND=[{OR:[{caseDocuments:{some:{}}},{documents:{some:{}}}]}]
  if(q.documents==='absent')Object.assign(filter,{caseDocuments:{none:{}},documents:{none:{}}})
  // Balance, activity and translated status rely on CRM rounding / alias rules.
  // Evaluate them over the complete bounded candidate set, without SQL truncation.
  const rows=await scan(db.case,filter,{
    ...nestedCase,status:true,totalValue:true,totalPaid:true,contractSigned:true,contractValue:true,
    ...(field!=='payment'&&{[field]:true}),documentsReady:true,
    _count:{select:{caseDocuments:true,documents:true}},
  },ctx.budget)
  // Legacy/new documents inherit the case tenant. A checklist association may
  // not connect two different cases, even if both belong to the same tenant.
  if(rows.length){
    const conflict=await db.$queryRaw`SELECT 1 FROM "CaseDocument" d
      JOIN "Case" c ON c.id=d."caseId"
      LEFT JOIN "CaseChecklistItem" item ON item.id=d."checklistItemId"
      WHERE c."organizationId"=${organizationId} AND c.id IN (${Prisma.join(rows.map(c=>c.id))})
        AND d."checklistItemId" IS NOT NULL AND item."caseId" IS DISTINCT FROM c.id LIMIT 1`
    if(conflict.length)deny()
  }
  // Separate bounded payments scan. A JOIN here would multiply case totals.
  const paid=new Map()
  const payments=await scan(db.payment,
    {caseId:{in:rows.map(c=>c.id)},case:{is:{organizationId,client:{is:{organizationId}}}}},
    {caseId:true,amount:true,date:true},{left:50000})
  for(const p of payments){
    const bucket=paid.get(p.caseId)??{all:0n,received:0n,count:0}
    const amount=cents(p.amount)
    bucket.all+=amount
    if(field!=='payment'||inRange(p.date,range)){bucket.received+=amount;bucket.count++}
    paid.set(p.caseId,bucket)
  }
  const out=[]
  for(const c of rows){
    const employee=validateCase(ctx,c)
    const active=isActiveCaseStatus(c.status),status=ctx.statusOf(c.status)
    const present=c._count.caseDocuments+c._count.documents>0
    const cost=cents(c.totalValue),payment=cents(c.totalPaid),diff=cost-payment
    const balance=diff>0n?'debt':diff<0n?'overpayment':'settled'
    if((q.status&&q.status!==status)||(q.active!=null&&q.active!==active)||
       (q.balance&&balance!==q.balance)||(q.documents&&
         !{present,absent:!present,ready:c.documentsReady,not_ready:!c.documentsReady}[q.documents]))continue
    const {received,all,count}=paid.get(c.id)??{all:0n,received:0n,count:0}
    const record={domain:'cases',url:base+'cases/'+c.id,employee,status,service:ref('service',c.serviceId),
      date:field==='payment'?null:day(c[field]),debt:money(diff>0n?diff:0n),
      overpayment:money(diff<0n?-diff:0n),receipts:money(received),paid:money(payment),journalPaid:money(all),paidMismatch:payment!==all}
    out.push({record,active,present,ready:c.documentsReady,signed:c.contractSigned,
      cost,payment,received,all,contract:cents(c.contractValue),diff,count,mismatch:payment!==all})
  }
  return out
}
async function leads(db,ctx){
  const {q,scope,organizationId,field,range}=ctx
  const filter={organizationId,...scope,...(range&&{[field]:range})}
  if(q.source)filter.source=q.source==='other'?{notIn:sources.options.filter(s=>s!=='other')}:q.source
  if(q.status&&q.status!=='status:other')filter.status=ctx.statuses.find(s=>ref('status',s.id)===q.status).name
  if(q.converted===true||field==='convertedAt')filter.AND=[{convertedClientId:{not:null}},{convertedAt:{lte:ctx.now}}]
  if(q.converted===false)filter.OR=[{convertedClientId:null},{convertedAt:null},{convertedAt:{gt:ctx.now}}]
  const rows=await scan(db.lead,filter,{employeeId:true,...assignment,status:true,source:true,
      convertedClientId:true,convertedAt:true,[field]:true},ctx.budget)
  const ids=[...new Set(rows.map(r=>r.convertedClientId).filter(id=>id!=null))]
  const own=await db.client.findMany({where:{organizationId,id:{in:ids}},select:{id:true},take:maxRecords})
  if(ids.length!==own.length)deny()
  const linked=new Map()
  for(const c of await scan(db.case,{organizationId,clientId:{in:ids}},nestedCase,{left:maxRecords})){
    validateCase(ctx,c)
    linked.set(c.clientId,(linked.get(c.clientId)??0)+1)
  }
  const out=[]
  for(const row of rows){
    const employee=ctx.person(row),status=ctx.statusOf(row.status)
    const converted=Boolean(row.convertedClientId&&row.convertedAt&&row.convertedAt<=ctx.now)
    const source=sources.options.includes(row.source)?row.source:'other'
    if((q.source&&q.source!==source)||(q.status&&q.status!==status)||
       (q.converted!=null&&q.converted!==converted)||(field==='convertedAt'&&!converted))continue
    out.push({client:converted?row.convertedClientId:null,record:{domain:'leads',url:base+'leads/'+row.id,
      employee,status,date:day(row[field]),source,converted,linkedCases:converted?linked.get(row.convertedClientId)??0:0}})
  }
  return out
}
async function tasks(db,ctx){
  const {q,scope,organizationId,field,range}=ctx
  const filter={organizationId,...scope,...(range&&{[field]:range})}
  const state=q.status??q.taskState
  if(state)filter.status=state==='done'?'done':{not:'done'}
  if(state==='overdue')filter.AND=[{dueDate:{lt:ctx.now}}]
  const rows=await scan(db.task,filter,{...assignment,status:true,dueDate:true,[field]:true},ctx.budget)
  const out=[]
  for(const row of rows){
    const employee=ctx.person(row),status=ctx.statusOf(row.status)
    const overdue=Boolean(status==='open'&&row.dueDate&&row.dueDate<ctx.now)
    if((q.status&&q.status!==status)||(q.taskState&&(q.taskState==='overdue'?!overdue:q.taskState!==status)))continue
    out.push({missing:row.dueDate===null,record:{domain:'tasks',url:base+'tasks?notificationTask='+row.id,
      employee,status,date:day(row[field]),overdue}})
  }
  return out
}
function summarize(domain,rows){
  const count=rows.length
  const num=fn=>rows.filter(fn).length
  if(domain==='leads'){
    const converted=num(r=>r.record.converted)
    const distinct=new Map(rows.filter(r=>r.client).map(r=>[r.client,r.record.linkedCases]))
    return {count,converted,conversionRate:count?converted/count:null,
      linkedCases:[...distinct.values()].reduce((a,b)=>a+b,0)}
  }
  if(domain==='tasks')return {count,open:num(r=>r.record.status==='open'),
    overdue:num(r=>r.record.overdue),withoutDueDate:num(r=>r.missing)}
  const sum=fn=>money(rows.reduce((acc,r)=>acc+fn(r),0n))
  const active=num(r=>r.active)
  return {count,active,closed:count-active,signedContracts:num(r=>r.signed),
    contractValue:sum(r=>r.contract),cost:sum(r=>r.cost),paid:sum(r=>r.payment),journalPaid:sum(r=>r.all),
    debt:sum(r=>r.diff>0n?r.diff:0n),debtors:num(r=>r.diff>0n),
    overpayment:sum(r=>r.diff<0n?-r.diff:0n),receipts:sum(r=>r.received),
    payments:rows.reduce((n,r)=>n+r.count,0),paidMismatchCases:num(r=>r.mismatch),
    withDocuments:num(r=>r.present),documentsReady:num(r=>r.ready)}
}
function groups(ctx,rows){
  const {q}=ctx
  if(q.groupBy==='none')return []
  const by=q.groupBy==='stage'?'status':q.groupBy
  const partitions=new Map()
  for(const r of rows){
    const key=r.record[by]
    if(!partitions.has(key))partitions.set(key,[])
    partitions.get(key).push(r)
  }
  bounded([...partitions],100)
  const score=s=>q.domain==='cases'
    ?BigInt((q.date==='payment'?s.receipts:q.balance==='overpayment'?s.overpayment:s.debt).replace('.',''))
    :BigInt(s.count)
  return [...partitions].map(([key,set])=>({key,label:label(ctx,key),...summarize(q.domain,set)}))
    .sort((a,b)=>score(a)===score(b)?a.key.localeCompare(b.key):score(a)>score(b)?-1:1)
}
export async function query(db,principal,input,checkSource=assertFixture){
  const q=normalized(input)
  const result=await db.$transaction(async tx=>{
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '3000ms'")
    await checkSource(tx)
    await check(tx,principal)
    const [{now}]=await tx.$queryRaw`SELECT transaction_timestamp() AS now`
    const range=monthRange(q)
    const ctx={budget:{left:maxRecords},...await staffContext(tx,principal,q),range,now,field:domains[q.domain].dates[q.date]}
    const rows=await ({cases,leads,tasks})[q.domain](tx,ctx)
    const records=rows.map(({record})=>({...record,employeeLabel:label(ctx,record.employee),
      statusLabel:label(ctx,record.status),...(record.service&&{serviceLabel:label(ctx,record.service)})}))
    return resultSchema.parse({filters:q,records,groups:groups(ctx,rows),total:summarize(q.domain,rows),
      asOf:now.toISOString(),currency:'PLN',timezone:'Europe/Warsaw',
      state:!records.length?'no_matching_records':!range&&q.date!=='payment'&&records.every(r=>!r.date)?'date_unavailable':'current',
      interpretation:'current_state_not_historical;payments_by_date_not_profit;paid_mismatch_compares_all_payments',
      period:range?{date:q.date,from:range.gte.toISOString(),toExclusive:range.lt.toISOString()}:null})
  },{isolationLevel:'RepeatableRead',timeout:8500,maxWait:1000})
  await check(db,principal)
  return result
}

// Operator-side synthetic review only. Never imported by the serving process.
// Pseudonymous trajectories stay in the private review workspace, never in the payload.
import {createHmac} from 'node:crypto'
import {Prisma} from '@prisma/client'
import {releaseDigest} from '../../src/lib/analytics/releaseIdentity.ts'
import {metricBundle} from '../../src/lib/analytics/bundle.ts'
import {analyticsPeriod} from '../../src/lib/analytics/policy.ts'
import {caseBreakdown} from '../../src/lib/analytics/caseBreakdown.ts'
import {CASE_CLOSED_MARKERS,caseStatusLabel} from '../../src/lib/caseI18n.ts'
import {summaryOutput} from '../../src/lib/mcp/schemas.mjs'
import {validateProjection} from '../ledger.mjs'
import {digest} from '../protocol.mjs'

const refuse=()=>{throw Error('CASE_REVIEW_REQUIRED')}
const statuses=['Новый','В работе','Ожидание документов','Решение получено','Отказ','Архив']
const statusCodes=['new','in_progress','waiting_documents','decision','refused','archived']
// CRM provisions an empty service dictionary. No global numeric IDs or fuzzy matching.
const services=[
  ['Временный вид на жительство','temporary_residence'],['Pobyt czasowy','temporary_residence'],
  ['Постоянный вид на жительство','permanent_residence'],['Pobyt stały','permanent_residence'],
  ['Долгосрочный резидент ЕС','eu_long_term'],['Rezydent długoterminowy UE','eu_long_term'],
  ['Гражданство','citizenship'],['Obywatelstwo','citizenship'],
  ['Разрешение на работу','work_permit'],['Zezwolenie na pracę','work_permit'],
]
const mapping=entries=>Prisma.join(entries.map(([name,code])=>Prisma.sql`WHEN ${name} THEN ${code}`),' ')
const statusMap=statuses.flatMap((name,i)=>['ru','uk','pl'].map(lang=>[caseStatusLabel(lang,name),statusCodes[i]]))
async function rowsFor(tx,org,asOf,months){
  const rows=await tx.$queryRaw(Prisma.sql`
    SELECT c.id, (cl.id IS NOT NULL AND (c."serviceId" IS NULL OR s.id IS NOT NULL)) AS valid,
      to_char(c."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Warsaw','YYYY-MM') AS month,
      CASE c.status ${mapping(statusMap)} ELSE 'other' END AS status,
      CASE WHEN c."serviceId" IS NULL THEN 'unassigned'
        ELSE CASE s.name ${mapping(services)} ELSE 'other' END END AS service,
      NOT EXISTS(SELECT 1 FROM unnest(ARRAY[${Prisma.join(CASE_CLOSED_MARKERS)}]::text[]) m(marker)
        WHERE translate(lower(c.status),'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯҐЄІЇ','абвгдеёжзийклмнопрстуфхцчшщъыьэюяґєії')
          LIKE '%'||m.marker||'%') AS active, c."documentsReady" AS ready
    FROM "Case" c
    LEFT JOIN "Client" cl ON cl.id=c."clientId" AND cl."organizationId"=c."organizationId"
    LEFT JOIN "Service" s ON s.id=c."serviceId" AND s."organizationId"=c."organizationId"
    WHERE c."organizationId"=${org} AND c."createdAt"<=(${asOf.toISOString()}::timestamptz AT TIME ZONE 'UTC')
    ORDER BY c.id LIMIT 100001`)
  if(rows.length>100000||rows.some(r=>!r.valid))refuse()
  return rows.map(({valid,id,month,...r})=>({id,month:months.includes(month)?month:'outside',...r}))
}
const seal=(key,org,data)=>createHmac('sha256',key).update(JSON.stringify([org,data])).digest('hex')
const small=n=>n>0&&n<5
function flattened(obj,prefix='',out={}){
  for(const [k,v] of Object.entries(obj)){
    const path=prefix+'/'+k
    if(typeof v==='number'&&k!=='rate')out[path]=v
    else if(v&&typeof v==='object')flattened(v,path,out)
  }
  return out
}
export function reviewCases({org,months,rows,key,asOf,history,pins}){
  if(!Buffer.isBuffer(key)||key.length!==32||!Array.isArray(history)||history.length>=12||
    !Array.isArray(pins)||history.length!==pins.length||rows.length>100000||
    !Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString()!==asOf)refuse()
  const mac=data=>seal(key,org,data)
  const groups=new Map(),members={}
  for(const {id,month,status,service,active,ready} of rows){
    if(typeof id!=='string'||!id||members[mac(id)])refuse()
    const atom=JSON.stringify([month,status,service,active,ready])
    members[mac(id)]=atom
    const entry=groups.get(atom)??{organizationId:org,month,status,service,active,ready,count:0}
    entry.count++;groups.set(atom,entry)
  }
  const counts=caseBreakdown(org,months,[...groups.values()])
  const next={asOf,members,totals:flattened(counts),prior:pins.at(-1)??null}
  const ids=new Set(Object.keys(members))
  for(const [i,old] of history.entries()){
    if(mac(old)!==pins[i]||old.prior!==(pins[i-1]??null)||old.asOf>=(history[i+1]??next).asOf)refuse()
    for(const id of Object.keys(old.members))ids.add(id)
    for(const [path,n] of Object.entries(next.totals)){
      if(small(Math.abs(n-old.totals[path])))refuse()
    }
  }
  if(ids.size>100000)refuse()
  // Include deletions and newcomers, and every prior release, not just the previous one.
  if(history.length){
    const trajectories=new Map()
    for(const id of ids){
      const path=JSON.stringify([...history,next].map(r=>r.members[id]??null))
      trajectories.set(path,(trajectories.get(path)??0)+1)
    }
    if([...trajectories.values()].some(small))refuse()
  }
  return {counts,privateReview:next,pin:mac(next),readyForPublication:false}
}

// Empty history alone cannot prove genesis. Check the isolated private release
// ledger as well as operator-held pins. Unknown legacy disclosures require review.
async function anchor(ledger,org,{mode,history,pins,key}){
  if(!ledger||!Array.isArray(history)||!Array.isArray(pins)||pins.length!==history.length||
    history.length>=12||!Buffer.isBuffer(key)||key.length!==32)refuse()
  return ledger.$transaction(async tx=>{
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3000ms'")
    const [target]=await tx.$queryRaw`SELECT current_database()='private_fixture' AND
      inet_server_addr()='127.0.0.1'::inet AND current_user='fixture_publisher' AS fixture`
    if(!target.fixture)refuse()
    const rows=await tx.$queryRaw`SELECT month,payload FROM analytics_private."Release"
      WHERE organization=${org} LIMIT 3`
    if(mode==='synthetic_genesis'&&!history.length&&!rows.length)return null
    if(mode!=='synthetic_successor'||!history.length||rows.length!==2)refuse()
    const prior=history.at(-1)
    if(seal(key,org,prior)!==pins.at(-1))refuse()
    for(const {month,payload} of rows){
      if(!['organization-v2','synthetic-projection-v2'].includes(month)||
        prior.releases?.[month]!==releaseDigest(org,month,payload))refuse()
    }
    return prior
  },{isolationLevel:'RepeatableRead',timeout:5000,maxWait:1000})
}

// One repeatable snapshot of CRM. asOf is an explicit synthetic fixture clock,
// never a way to reconstruct historical organization state in a real database.
export async function prepareCases(crm,actor,month,asOf,review){
  const org=actor.organizationId
  if(!org||!Number.isSafeInteger(actor.id)||!Number.isSafeInteger(actor.sessionVersion))refuse()
  if(!(asOf instanceof Date)||!Number.isFinite(asOf.getTime())||!review)refuse()
  const prior=await anchor(review.ledger,org,review)
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit'}).formatToParts(asOf)
  const year=Number(parts.find(p=>p.type==='year').value),current=Number(parts.find(p=>p.type==='month').value)
  const months=Array.from({length:12},(_,i)=>new Date(Date.UTC(year,current-13+i,1)).toISOString().slice(0,7))
  const period=m=>analyticsPeriod({month:m,metric:'summary'},asOf)
  const {from,to}=period(month)
  const {snapshot,rows}=await crm.$transaction(async tx=>{
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3000ms'")
    const [target]=await tx.$queryRaw`SELECT current_database()='crm_fixture' AND inet_server_addr() IS NULL AS fixture`
    if(!target.fixture||!await tx.user.findFirst({where:{id:actor.id,organizationId:org,sessionVersion:actor.sessionVersion,
      restrictedAccess:false,role:{in:['admin','owner']},organization:{status:'active'}},select:{id:true}}))refuse()
    return {snapshot:await metricBundle(tx,org,period(months[0]).from,period(months.at(-1)).to,asOf,months),
      rows:await rowsFor(tx,org,asOf,months)}
  },{isolationLevel:'RepeatableRead',timeout:8000,maxWait:1000})
  const {counts,privateReview}=reviewCases({...review,org,months,rows,asOf:snapshot.asOf})
  const payload=summaryOutput.parse({schemaVersion:'2',month,timezone:'Europe/Warsaw',from:from.toISOString(),
    toExclusive:to.toISOString(),asOf:snapshot.asOf,
    populations:{monthly:'records_created_in_selected_month_with_state_at_asOf',current:'all_records_existing_at_asOf;frozen_inventory;not_historical_organization_snapshot'},
    privacy:{minimumCell:5,policyVersion:'2',release:'immutable_organization_bundle',limitations:'joint_month_and_outside_window_complement_suppression;not_formal_differential_privacy;no_automatic_refresh'},
    metrics:{...snapshot.cohorts[month],...snapshot.current},
    cases:{atRelease:counts.atRelease,createdInMonth:counts.createdByMonth[month]}})
  // Only case trajectories have been reviewed. Do not refresh unrelated
  // families (including cohorts omitted from the one-month public projection).
  const omitCases=metrics=>Object.fromEntries(Object.entries(metrics).filter(([id])=>
    !['cases_active','current_cases_active','documents_ready','current_documents_ready'].includes(id)))
  privateReview.nonCase=releaseDigest(org,month,[omitCases(snapshot.current),
    Object.fromEntries(months.map(m=>[m,omitCases(snapshot.cohorts[m])]))])
  if(prior&&prior.nonCase!==privateReview.nonCase)refuse()
  privateReview.releases={
    'organization-v2':releaseDigest(org,'organization-v2',snapshot),
    'synthetic-projection-v2':releaseDigest(org,'synthetic-projection-v2',payload),
  }
  const pin=seal(review.key,org,privateReview)
  const release=digest(['synthetic',org,payload])
  validateProjection([{payload}],{pin:{organizationId:org},release})
  return {payload,release,pin,privateReview,readyForPublication:false}
}

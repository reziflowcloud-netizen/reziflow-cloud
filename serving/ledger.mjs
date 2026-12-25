import {assertServingBackend,assertTestRezidentsBackend} from '../src/lib/mcp/hostedProfileAttestation.ts'
import {summaryOutput} from '../src/lib/mcp/schemas.mjs'
import {ANALYTICS_CATALOG,AnalyticsError} from '../src/lib/analytics/policy.ts'
import {deny,digest} from './protocol.mjs'
// McpPrivateStore.locked owns one transaction. Never call the pool recursively.
export function protectedTransaction(raw,fn){
  return raw.$transaction(async tx=>{
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3000ms'")
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout='500ms'")
    // Shared across all workers, clients, and revisions. No queue or replay.
    // The two-int lock namespace is disjoint from the bigint org locks.
    const [slot]=await tx.$queryRaw`SELECT CASE
      WHEN pg_catalog.pg_try_advisory_xact_lock(804554,1) THEN 1
      WHEN pg_catalog.pg_try_advisory_xact_lock(804554,2) THEN 2 ELSE 0 END AS n`
    if(!slot?.n)throw new AnalyticsError(503,'REQUEST_UNAVAILABLE')
    return fn(tx)
  },{maxWait:500,timeout:8500})
}
export function privateFacade(raw,attestation,ticket){
  const transaction=fn=>protectedTransaction(raw,async tx=>{
    if(ticket)await assertTestRezidentsBackend(tx,attestation,ticket)
    else await assertServingBackend(tx,attestation)
    const result=await fn(tx)
    ticket?.assertFresh()
    return result
  })
  return Object.freeze({$transaction:transaction,
    $queryRaw:(...args)=>transaction(tx=>tx.$queryRaw(...args)),
    $executeRaw:(...args)=>transaction(tx=>tx.$executeRaw(...args))})
}

export async function lockedProjection(tx,config){
  const {pin:{id,organizationId:org},release}=config
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${org},0))`
  for(const [scope,max] of [['org:'+org,120],['actor:'+org+':'+id,30]]){
    const rows=await tx.$queryRaw`INSERT INTO analytics_private."Quota" (scope,minute,count)
      VALUES (${scope},date_trunc('minute',statement_timestamp()),1)
      ON CONFLICT (scope,minute) DO UPDATE SET count="Quota".count+1 WHERE "Quota".count<${max} RETURNING count`
    if(rows.length!==1)throw new AnalyticsError(429,'RATE_LIMITED')
  }
  const rows=await tx.$queryRaw`SELECT payload FROM analytics_private."Release" WHERE organization=${org} AND month='synthetic-projection-v2'`
  return validateProjection(rows,config)
}
export function validateProjection(rows,{pin:{organizationId:org},release}){
  if(rows.length!==1)deny()
  const bundle=summaryOutput.parse(rows[0].payload)
  if(digest(['synthetic',org,bundle])!==release)deny()
  for(const {value} of Object.values(bundle.metrics)){
    if(value===null)continue
    const cells=typeof value==='number'?[value]:Object.entries(value).filter(([k])=>k!=='rate').map(([,v])=>v)
    if(cells.some(n=>n>0&&n<5))deny()
    if(typeof value==='object'){
      const total=value.cohort??value.active,part=value.converted??value.ready
      if(total!==undefined&&(part>total||(part<total&&total-part<5)))deny()
    }
  }
  if(bundle.cases)validateCases(bundle)
  return bundle
}

function validateCases({cases,metrics}){
  const {atRelease:all,createdInMonth:month}=cases
  const gap=n=>n<0||(n>0&&n<5)
  for(const [group,active] of [[all,metrics.current_cases_active],[month,metrics.cases_active]]){
    if(!active||active.state!==group.active.state||active.value!==group.active.value)deny()
    if(group.total.value!==null&&group.active.value+group.closed.value!==group.total.value)deny()
    if(group.byStatus.state!==group.byService.state)deny()
    for(const [key,item] of Object.entries(group)){
      const detail=key.startsWith('by')
      if(item.value===null){
        if(!detail&&group.total.value!==null)deny()
        continue
      }
      const n=detail?Object.values(item.value).reduce((a,b)=>a+b,0):item.value
      if(group.total.value===null||detail&&n!==group.total.value||!Number.isSafeInteger(n)||(n===0)!==(item.state==='zero'))deny()
    }
  }
  for(const key of Object.keys(all)){
    const a=all[key].value,m=month[key].value
    if(a===null||m===null){if(a!==m)deny();continue}
    if(typeof a==='number'?gap(a-m):Object.keys(a).some(k=>gap(a[k]-m[k])))deny()
  }
}

function coverage(bundle){
  const group=bundle.cases?.atRelease
  return {availablePeriods:[bundle.month],asOf:bundle.asOf,caseType:'service',
    other:'unclassified_or_custom_labels',caseBreakdown:!group?'legacy_release_missing_case_breakdown':
      group.total.value===null?'suppressed_k5':group.byStatus.value===null?'detail_suppressed_k5':'included'}
}
export function catalogFor(bundle){
  return {schemaVersion:'2',metrics:ANALYTICS_CATALOG,coverage:coverage(bundle),
    caseFields:['total','active','closed','byStatus','byService']}
}
export function summaryFor(bundle,{month,metric}){
  const {metrics,cases,...fixed}=bundle
  const requested={...fixed,coverage:coverage(bundle),requestedMonth:month}
  if(month!==bundle.month)return {...requested,periodState:'period_not_in_release',metrics:{}}
  if(metric!=='summary'&&!Object.hasOwn(metrics,metric))deny()
  return {...requested,periodState:'published',metrics:metric==='summary'?metrics:{[metric]:metrics[metric]},
    ...(metric==='summary'&&cases?{cases}:{})}
}

import type { PrismaClient } from '@prisma/client'
import { ANALYTICS_CATALOG, AnalyticsError, METRICS, SOURCES, STATUSES, analyticsPeriod, type Metric, type Result } from './policy.ts'
import { metricBundle } from './bundle.ts'
import type { AnalyticsReleaseStore, AnalyticsSnapshot } from './releaseStore.ts'

export type AnalyticsPrincipal={id:number;organizationId:string;sessionVersion:number}
export function createAnalyticsService(db:PrismaClient,releases:AnalyticsReleaseStore,clock:()=>Date=()=>new Date()) {
  async function authorize(principal:AnalyticsPrincipal,client?:Pick<PrismaClient,'user'>):Promise<void>{
    if(!principal||!Number.isInteger(principal.id)||principal.id<=0||typeof principal.organizationId!=='string'||!principal.organizationId||principal.organizationId.length>80||!Number.isInteger(principal.sessionVersion))throw new AnalyticsError(403,'FORBIDDEN')
    if(!client){
      try{return await db.$transaction(async tx=>{
        await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
        await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '3000ms'")
        return authorize(principal,tx as Pick<PrismaClient,'user'>)
      },{timeout:4000,maxWait:1000})}catch(error){if(error instanceof AnalyticsError)throw error;throw new AnalyticsError(503,'ANALYTICS_UNAVAILABLE')}
    }
    const user=await client.user.findFirst({where:{id:principal.id,organizationId:principal.organizationId},select:{role:true,restrictedAccess:true,sessionVersion:true,organization:{select:{status:true}}}}).catch(()=>{throw new AnalyticsError(503,'ANALYTICS_UNAVAILABLE')})
    if(!user||!['owner','admin'].includes(user.role)||user.restrictedAccess||user.sessionVersion!==principal.sessionVersion||user.organization?.status!=='active')throw new AnalyticsError(403,'FORBIDDEN')
  }
  function project(snapshot:AnalyticsSnapshot,month:string,metric:Metric|'summary') {
    if(snapshot.version!=='2'||!Number.isFinite(Date.parse(snapshot.asOf))||new Date(snapshot.asOf).toISOString()!==snapshot.asOf)throw new AnalyticsError(503,'ANALYTICS_UNAVAILABLE')
    if(!snapshot.cohorts?.[month])throw new AnalyticsError(409,'RELEASE_PERIOD_UNAVAILABLE')
    const metrics:Partial<Record<Metric,Result>>={}
    for(const id of metric==='summary'?METRICS:[metric]){
      const item=id.startsWith('current_')?snapshot.current?.[id]:snapshot.cohorts[month]?.[id]
      if(!item||!['value','zero','suppressed','unavailable'].includes(item.state))throw new AnalyticsError(503,'ANALYTICS_UNAVAILABLE')
      let value:Result['value']=null
      if(item.state==='value'||item.state==='zero'){
        const keys=id==='leads_by_source'?SOURCES:id==='leads_by_status'?STATUSES:id==='lead_conversion'?['converted','cohort','rate']:['documents_ready','current_documents_ready'].includes(id)?['ready','active','rate']:null
        if(keys){
          const record=item.value as Record<string,number>
          if(!record||typeof record!=='object'||keys.some(key=>typeof record[key]!=='number'||!Number.isFinite(record[key])||record[key]<0||(key==='rate'?record[key]>1:!Number.isSafeInteger(record[key]))))throw new AnalyticsError(503,'ANALYTICS_UNAVAILABLE')
          value=Object.fromEntries(keys.map(key=>[key,record[key]]))
        }else{
          if(typeof item.value!=='number'||!Number.isSafeInteger(item.value)||item.value<0)throw new AnalyticsError(503,'ANALYTICS_UNAVAILABLE')
          value=item.value
        }
      }
      metrics[id]={state:item.state,value}
    }
    return metrics
  }
  return {
    async catalog(principal:AnalyticsPrincipal){await authorize(principal);return ANALYTICS_CATALOG},
    async query(principal:AnalyticsPrincipal,input:unknown){
      await authorize(principal)
      const now=clock(),period=analyticsPeriod(input,now)
      const local=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit'}).formatToParts(now)
      const year=Number(local.find(p=>p.type==='year')!.value),month=Number(local.find(p=>p.type==='month')!.value)
      const months=Array.from({length:12},(_,i)=>new Date(Date.UTC(year,month-13+i,1)).toISOString().slice(0,7))
      const first=analyticsPeriod({month:months[0],metric:'summary'},now),last=analyticsPeriod({month:months[11],metric:'summary'},now)
      await releases.assertSeparateFrom(db)
      const snapshot=await releases.getOrCreate(principal.organizationId,principal.id,'organization-v2',()=>db.$transaction(async tx=>{
        await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
        await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '3000ms'")
        await authorize(principal,tx as Pick<PrismaClient,'user'>)
        return metricBundle(tx,principal.organizationId,first.from,last.to,now,months)
      },{isolationLevel:'RepeatableRead',timeout:8000,maxWait:1000}))
      const output={schemaVersion:'2',month:period.month,timezone:'Europe/Warsaw',from:period.from.toISOString(),toExclusive:period.to.toISOString(),asOf:snapshot.asOf,
        populations:{monthly:'records_created_in_selected_month_with_state_at_asOf',current:'all_records_existing_at_asOf;frozen_inventory;not_historical_organization_snapshot'},
        privacy:{minimumCell:5,policyVersion:'2',release:'immutable_organization_bundle',limitations:'joint_month_and_outside_window_complement_suppression;not_formal_differential_privacy;no_automatic_refresh'},metrics:project(snapshot,period.month,period.metric)}
      if(Buffer.byteLength(JSON.stringify(output),'utf8')>32768)throw new AnalyticsError(503,'RESPONSE_LIMIT')
      return output
    },
  }
}

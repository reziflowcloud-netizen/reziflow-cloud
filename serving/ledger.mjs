import {assertServingBackend} from '../src/lib/mcp/hostedProfileAttestation.ts'
import {summaryOutput} from '../src/lib/mcp/schemas.mjs'
import {AnalyticsError} from '../src/lib/analytics/policy.ts'
import {deny,digest} from './protocol.mjs'
// McpPrivateStore.locked owns one transaction. Never call the pool recursively.
export function privateFacade(raw,attestation){
  const transaction=fn=>raw.$transaction(async tx=>{
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3000ms'")
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout='500ms'")
    await assertServingBackend(tx,attestation)
    return fn(tx)
  },{maxWait:500,timeout:8500})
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
  if(rows.length!==1)deny()
  const bundle=summaryOutput.parse(rows[0].payload)
  if(digest(['synthetic',org,bundle])!==release)deny()
  return bundle
}


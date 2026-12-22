import { Prisma, type PrismaClient } from '@prisma/client'
import { AnalyticsError } from './policy.ts'
import type { AnalyticsBundle } from './bundle.ts'
import {releaseDigest} from './releaseIdentity.ts'
export type AnalyticsSnapshot=AnalyticsBundle
export interface AnalyticsReleaseStore {
  assertSeparateFrom(crm:PrismaClient):Promise<void>
  // Required durable, atomic, immutable release and shared per-org/user budgets.
  // A process-local cache is deliberately NOT a valid default implementation.
  getOrCreate(org:string,user:number,month:string,create:()=>Promise<AnalyticsSnapshot>):Promise<AnalyticsSnapshot>
}
export class PostgresAnalyticsReleaseStore implements AnalyticsReleaseStore {
  // This MUST be a separate private aggregate/ledger database, never CRM's
  // administrative client. Provisioning is out-of-band; there is no runtime DDL.
  private readonly ledger:PrismaClient
  private readonly pins?:ReadonlyMap<string,string>
  constructor(ledger:PrismaClient,{pins}:{pins?:ReadonlyMap<string,string>}={}) {this.ledger=ledger;this.pins=pins}
  async assertSeparateFrom(crm:PrismaClient) {
    const identity=(client:PrismaClient)=>client.$transaction(async tx=>{
      await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
      await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '1000ms'")
      return tx.$queryRaw<{name:string;databaseOid:string;clusterIdentity:string}[]>`
        SELECT current_database() AS name,(SELECT oid::text FROM pg_database WHERE datname=current_database()) AS "databaseOid",
          (SELECT system_identifier::text FROM pg_control_system()) AS "clusterIdentity"`
    },{timeout:2000,maxWait:500})
    try{
      const [a,b]=await Promise.all([identity(crm),identity(this.ledger)])
      if(!a[0]||!b[0]||!/^\d+$/.test(a[0].databaseOid)||!/^\d+$/.test(b[0].databaseOid)||!/^\d{10,20}$/.test(a[0].clusterIdentity)||!/^\d{10,20}$/.test(b[0].clusterIdentity)||(a[0].databaseOid===b[0].databaseOid&&a[0].clusterIdentity===b[0].clusterIdentity))throw new AnalyticsError(503,'SEPARATE_LEDGER_REQUIRED')
    }catch(error){if(error instanceof AnalyticsError)throw error;throw new AnalyticsError(503,'ANALYTICS_UNAVAILABLE')}
  }
  async getOrCreate(org:string,user:number,month:string,create:()=>Promise<AnalyticsSnapshot>) {
    try {return await this.ledger.$transaction(async tx=>{
      await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '3000ms'")
      await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '500ms'")
      // Serial admission bounds snapshot computation to one per organization.
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${org},0))`
      for(const [scope,max] of [[`org:${org}`,120],[`actor:${org}:${user}`,30]] as const){
        const quota=await tx.$queryRaw<{count:number}[]>(Prisma.sql`
          INSERT INTO analytics_private."Quota" (scope,minute,count) VALUES (${scope},date_trunc('minute',statement_timestamp()),1)
          ON CONFLICT (scope,minute) DO UPDATE SET count="Quota".count+1 WHERE "Quota".count<${max} RETURNING count`)
        if(!quota.length)throw new AnalyticsError(429,'RATE_LIMITED')
      }
      const [existing]=await tx.$queryRaw<{payload:AnalyticsSnapshot}[]>`
        SELECT payload FROM analytics_private."Release" WHERE organization=${org} AND month=${month}`
      if(existing){
        if(this.pins&&this.pins.get(org)!==releaseDigest(org,month,existing.payload))throw new AnalyticsError(503,'APPROVED_RELEASE_MISMATCH')
        return existing.payload
      }
      // Hosted Production serves prepublished, approved immutable payloads only.
      // A partial/old backup must never silently recompute a different disclosure.
      if(this.pins)throw new AnalyticsError(503,'APPROVED_RELEASE_REQUIRED')
      const [legacy]=await tx.$queryRaw<{present:boolean}[]>`SELECT EXISTS (SELECT 1 FROM analytics_private."Release" WHERE organization=${org}) AS present`
      if(legacy?.present)throw new AnalyticsError(409,'PRIVACY_REVIEW_REQUIRED')
      const snapshot=await create()
      await tx.$executeRaw`INSERT INTO analytics_private."Release" (organization,month,payload) VALUES (${org},${month},${JSON.stringify(snapshot)}::jsonb)`
      return snapshot
    },{timeout:10000,maxWait:500})}catch(error){
      if(error instanceof AnalyticsError)throw error
      throw new AnalyticsError(503,'ANALYTICS_UNAVAILABLE')
    }
  }
}

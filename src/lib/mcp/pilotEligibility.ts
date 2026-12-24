import type {AnalyticsPrincipal} from '../analytics/service.ts'
import {AnalyticsError} from '../analytics/policy.ts'
import {isMcpDemo} from './demoPolicy.ts'

// Only for a verified session or current ledger grant. The Analytics operation
// performs the fresh role, restriction, tenant status and session-version read.
export function withPilotEligibility<T>(
  actor:AnalyticsPrincipal,
  pin:{id:number;organizationId:string}|undefined,
  operation:(principal:AnalyticsPrincipal)=>Promise<T>
):Promise<T>{
  if(!actor||!pin||isMcpDemo(actor)||actor.id!==pin.id||actor.organizationId!==pin.organizationId)
    throw new AnalyticsError(403,'MCP_PILOT_NOT_APPROVED')
  return operation(actor)
}

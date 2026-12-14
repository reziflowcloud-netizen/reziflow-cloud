import { warsawTimestamp } from '../warsawDateTime.ts'

export const MONTHLY_METRICS = ['leads_created','leads_by_source','leads_by_status','lead_conversion','clients_created','cases_active','documents_ready','tasks_open','tasks_overdue'] as const
export const CURRENT_METRICS = ['current_cases_active','current_documents_ready','current_tasks_open','current_tasks_overdue'] as const
export const METRICS = [...MONTHLY_METRICS,...CURRENT_METRICS] as const
export type MonthlyMetric = typeof MONTHLY_METRICS[number]
export type Metric = typeof METRICS[number]
export const SOURCES = ['manual','instagram','facebook','quiz','target','website','facebook_lead_ads','instagram_lead_ads','meta_lead_ads_unknown','other'] as const
export const STATUSES = ['new','contact','qualified','warming','ready','rejected','converted','other'] as const
export const ANALYTICS_CATALOG = Object.freeze(METRICS.map(id => Object.freeze({ id,
  unit: id.includes('_by_') ? 'distribution' : ['lead_conversion','documents_ready','current_documents_ready'].includes(id) ? 'ratio' : 'count',
  period: id.startsWith('current_')?'inventory_at_organization_release':'one_closed_calendar_month', timezone: 'Europe/Warsaw', minimumCell: 5,
  population: id.startsWith('current_') ? 'all_records_existing_at_immutable_organization_release;not_historical_organization_state'
    : id.startsWith('cases') || id==='documents_ready' ? 'cases_created_in_month; active=existing_CRM_case_status_policy; current_frozen_state'
    : id.startsWith('tasks') ? 'tasks_created_in_month; open=status_not_done; overdue=dueDate_before_asOf'
    : id==='lead_conversion' ? 'leads_created_in_month; converted=valid_same_tenant_client_and_convertedAt_by_asOf'
    : 'records_created_in_month; current_frozen_state',
})))
export class AnalyticsError extends Error {
  status:number
  code:string
  constructor(status: number, code: string) { super(code);this.status=status;this.code=code }
}
export function analyticsPeriod(input: unknown, now: Date) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new AnalyticsError(400,'INVALID_QUERY')
  const raw=input as Record<string,unknown>
  if(Object.keys(raw).some(key=>!['metric','month'].includes(key)) || Object.keys(raw).length!==2
    || ![...METRICS,'summary'].includes(raw.metric as Metric)
    || typeof raw.month!=='string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(raw.month)) throw new AnalyticsError(400,'INVALID_QUERY')
  const [year,month]=raw.month.split('-').map(Number)
  const index=year*12+month-1, current=now.getUTCFullYear()*12+now.getUTCMonth()
  // Calendar month in Warsaw, including at a UTC month boundary.
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit'}).formatToParts(now)
  const localIndex=Number(parts.find(p=>p.type==='year')!.value)*12+Number(parts.find(p=>p.type==='month')!.value)-1
  if(!Number.isFinite(current)||index>=localIndex||index<localIndex-12)throw new AnalyticsError(400,'PERIOD_OUT_OF_RANGE')
  const next=new Date(Date.UTC(year,month,1)).toISOString().slice(0,7)
  return {metric:raw.metric as Metric|'summary',month:raw.month,
    from:new Date(warsawTimestamp(`${raw.month}-01T00:00:00`)),to:new Date(warsawTimestamp(`${next}-01T00:00:00`))}
}
export type Result = {state:'value'|'zero'|'suppressed'|'unavailable';value:number|Record<string,number>|null}
export function numeric(value:number):Result { return {state:value===0?'zero':'value',value} }
export const suppressed=():Result=>({state:'suppressed',value:null})
export const unavailable=():Result=>({state:'unavailable',value:null})
export function unsafeCells(rows:readonly {count:number}[]) { return rows.some(row=>row.count>0&&row.count<5) }

import { Prisma } from '@prisma/client'
import { CASE_CLOSED_MARKERS } from '../caseI18n.ts'
import { MONTHLY_METRICS, SOURCES, STATUSES, numeric, suppressed, unavailable, unsafeCells, type Result } from './policy.ts'

type Group={month:string;count:number}
type LeadGroup=Group&{source:string;status:string;converted:boolean}
type CaseGroup=Group&{active:boolean;ready:boolean}
type TaskGroup=Group&{open:boolean;overdue:boolean}
export type AnalyticsBundle={version:'2';asOf:string;cohorts:Record<string,Record<string,Result>>;current:Record<string,Result>}

export async function metricBundle(tx:Prisma.TransactionClient,org:string,from:Date,to:Date,asOf:Date,months:string[]):Promise<AnalyticsBundle> {
  const bucket=(alias:'l'|'c'|'t')=>Prisma.sql`CASE WHEN ${Prisma.raw(alias)}."createdAt">=(${from.toISOString()}::timestamptz AT TIME ZONE 'UTC')
    AND ${Prisma.raw(alias)}."createdAt"<(${to.toISOString()}::timestamptz AT TIME ZONE 'UTC')
    THEN to_char(${Prisma.raw(alias)}."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Warsaw','YYYY-MM') ELSE 'outside' END`
  // Only fixed server-owned aliases enter Prisma.raw. No model SQL or labels.
  const leads=await tx.$queryRaw<LeadGroup[]>(Prisma.sql`
    SELECT ${bucket('l')} AS month,
      CASE WHEN l.source IN (${Prisma.join(SOURCES.slice(0,-1))}) THEN l.source ELSE 'other' END AS source,
      CASE l.status WHEN 'Новый' THEN 'new' WHEN 'Первый контакт' THEN 'contact' WHEN 'Квалификация' THEN 'qualified'
      WHEN 'Прогрев' THEN 'warming' WHEN 'Готов к сделке' THEN 'ready' WHEN 'Не подходит' THEN 'rejected'
      WHEN 'Переведён в клиента' THEN 'converted' ELSE 'other' END AS status,
      (l."convertedClientId" IS NOT NULL AND l."convertedAt" IS NOT NULL AND l."convertedAt"<=(${asOf.toISOString()}::timestamptz AT TIME ZONE 'UTC')) AS converted,
      COUNT(*)::int AS count FROM "Lead" l WHERE l."organizationId"=${org}
      AND l."createdAt">=(${from.toISOString()}::timestamptz AT TIME ZONE 'UTC') AND l."createdAt"<(${to.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      AND (l."convertedClientId" IS NULL OR EXISTS (SELECT 1 FROM "Client" c WHERE c.id=l."convertedClientId" AND c."organizationId"=l."organizationId")) GROUP BY 1,2,3,4`)
  const clients=await tx.$queryRaw<Group[]>(Prisma.sql`
    SELECT ${bucket('c')} AS month,COUNT(*)::int AS count FROM "Client" c WHERE c."organizationId"=${org}
      AND c."createdAt">=(${from.toISOString()}::timestamptz AT TIME ZONE 'UTC') AND c."createdAt"<(${to.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY 1,EXISTS (SELECT 1 FROM "Lead" l WHERE l."organizationId"=c."organizationId" AND l."convertedClientId"=c.id
        AND l."createdAt">=(date_trunc('month',c."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Warsaw') AT TIME ZONE 'Europe/Warsaw' AT TIME ZONE 'UTC')
        AND l."createdAt"<((date_trunc('month',c."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Warsaw')+interval '1 month') AT TIME ZONE 'Europe/Warsaw' AT TIME ZONE 'UTC'))`)
  const cases=await tx.$queryRaw<CaseGroup[]>(Prisma.sql`
    SELECT ${bucket('c')} AS month,NOT EXISTS (SELECT 1 FROM unnest(ARRAY[${Prisma.join(CASE_CLOSED_MARKERS)}]::text[]) AS m(marker)
      WHERE translate(lower(c.status),'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯҐЄІЇ','абвгдеёжзийклмнопрстуфхцчшщъыьэюяґєії') LIKE '%'||m.marker||'%') AS active,c."documentsReady" AS ready,COUNT(*)::int AS count
      FROM "Case" c JOIN "Client" customer ON customer.id=c."clientId" AND customer."organizationId"=c."organizationId"
      WHERE c."organizationId"=${org} AND c."createdAt"<=(${asOf.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      AND (c."serviceId" IS NULL OR EXISTS (SELECT 1 FROM "Service" s WHERE s.id=c."serviceId" AND s."organizationId"=c."organizationId")) GROUP BY 1,2,3`)
  const tasks=await tx.$queryRaw<TaskGroup[]>(Prisma.sql`
    SELECT ${bucket('t')} AS month,(t.status<>'done') AS open,(t.status<>'done' AND t."dueDate"<(${asOf.toISOString()}::timestamptz AT TIME ZONE 'UTC')) IS TRUE AS overdue,COUNT(*)::int AS count
      FROM "Task" t WHERE t."organizationId"=${org} AND t."createdAt"<=(${asOf.toISOString()}::timestamptz AT TIME ZONE 'UTC') GROUP BY 1,2,3`)
  const sum=(rows:Group[])=>rows.reduce((n,row)=>n+row.count,0)
  const caseUnsafe=unsafeCells(cases),taskUnsafe=unsafeCells(tasks)
  const caseMetrics=(rows:CaseGroup[]):Result[]=>{const active=sum(rows.filter(r=>r.active)),ready=sum(rows.filter(r=>r.active&&r.ready));return [caseUnsafe?suppressed():numeric(active),caseUnsafe?suppressed():active?{state:'value',value:{ready,active,rate:ready/active}}:unavailable()]}
  const taskMetrics=(rows:TaskGroup[]):Result[]=>[taskUnsafe?suppressed():numeric(sum(rows.filter(r=>r.open))),taskUnsafe?suppressed():numeric(sum(rows.filter(r=>r.overdue)))]
  const cohorts:AnalyticsBundle['cohorts']={}
  for(const month of months){
    const cohort=leads.filter(row=>row.month===month),total=sum(cohort),converted=sum(cohort.filter(row=>row.converted)),clientRows=clients.filter(row=>row.month===month)
    const group=(key:'source'|'status',codes:readonly string[])=>Object.fromEntries(codes.map(code=>[code,sum(cohort.filter(row=>row[key]===code))]))
    const [active,ready]=caseMetrics(cases.filter(row=>row.month===month)),[open,overdue]=taskMetrics(tasks.filter(row=>row.month===month))
    const metrics:Record<string,Result>={leads_created:numeric(total),leads_by_source:total?{state:'value',value:group('source',SOURCES)}:unavailable(),leads_by_status:total?{state:'value',value:group('status',STATUSES)}:unavailable(),lead_conversion:total?{state:'value',value:{converted,cohort:total,rate:converted/total}}:unavailable(),clients_created:unsafeCells(clientRows)?suppressed():numeric(sum(clientRows)),cases_active:active,documents_ready:ready,tasks_open:open,tasks_overdue:overdue}
    if(unsafeCells(cohort))for(const id of ['leads_created','leads_by_source','leads_by_status','lead_conversion'])metrics[id]=suppressed()
    cohorts[month]=Object.fromEntries(MONTHLY_METRICS.map(id=>[id,metrics[id]]))
  }
  // All cohort + outside-window atoms guard inventory-minus-month subtraction.
  // Inventory and all months share ONE durable org release and one asOf.
  const [active,ready]=caseMetrics(cases),[open,overdue]=taskMetrics(tasks)
  return {version:'2',asOf:asOf.toISOString(),cohorts,current:{current_cases_active:active,current_documents_ready:ready,current_tasks_open:open,current_tasks_overdue:overdue}}
}

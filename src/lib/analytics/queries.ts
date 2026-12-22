import { Prisma } from '@prisma/client'
import { CASE_CLOSED_MARKERS } from '../caseI18n.ts'
import { MONTHLY_METRICS as METRICS, SOURCES, STATUSES, numeric, suppressed, unavailable, unsafeCells, type MonthlyMetric as Metric, type Result } from './policy.ts'

export async function metricSnapshot(tx:Prisma.TransactionClient,org:string,from:Date,to:Date,asOf:Date) {
  // No identifier, expression, SQL, filter, label or tenant comes from model input.
  // CASE outputs are fixed safe codes; all unknown/custom CRM text becomes other.
  const leads=await tx.$queryRaw<{source:string;status:string;converted:boolean;count:number}[]>(Prisma.sql`
    SELECT CASE WHEN l.source IN (${Prisma.join(SOURCES.slice(0,-1))}) THEN l.source ELSE 'other' END AS source,
      CASE l.status WHEN 'Новый' THEN 'new' WHEN 'Первый контакт' THEN 'contact' WHEN 'Квалификация' THEN 'qualified'
      WHEN 'Прогрев' THEN 'warming' WHEN 'Готов к сделке' THEN 'ready' WHEN 'Не подходит' THEN 'rejected'
      WHEN 'Переведён в клиента' THEN 'converted' ELSE 'other' END AS status,
      (l."convertedClientId" IS NOT NULL AND l."convertedAt" IS NOT NULL AND l."convertedAt"<=(${asOf.toISOString()}::timestamptz AT TIME ZONE 'UTC')) AS converted,
      COUNT(*)::int AS count FROM "Lead" l WHERE l."organizationId"=${org}
      AND l."createdAt">=(${from.toISOString()}::timestamptz AT TIME ZONE 'UTC') AND l."createdAt"<(${to.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      AND (l."convertedClientId" IS NULL OR EXISTS (SELECT 1 FROM "Client" c WHERE c.id=l."convertedClientId" AND c."organizationId"=l."organizationId"))
      GROUP BY 1,2,3`)
  const clients=await tx.$queryRaw<{count:number}[]>(Prisma.sql`
    SELECT COUNT(*)::int AS count FROM "Client" c WHERE c."organizationId"=${org}
      AND c."createdAt">=(${from.toISOString()}::timestamptz AT TIME ZONE 'UTC') AND c."createdAt"<(${to.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY EXISTS (SELECT 1 FROM "Lead" l WHERE l."organizationId"=c."organizationId" AND l."convertedClientId"=c.id
        AND l."createdAt">=(${from.toISOString()}::timestamptz AT TIME ZONE 'UTC') AND l."createdAt"<(${to.toISOString()}::timestamptz AT TIME ZONE 'UTC'))`)
  const cases=await tx.$queryRaw<{active:boolean;ready:boolean;count:number}[]>(Prisma.sql`
    SELECT NOT EXISTS (SELECT 1 FROM unnest(ARRAY[${Prisma.join(CASE_CLOSED_MARKERS)}]::text[]) AS m(marker)
      WHERE translate(lower(c.status),'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯҐЄІЇ','абвгдеёжзийклмнопрстуфхцчшщъыьэюяґєії') LIKE '%'||m.marker||'%') AS active,c."documentsReady" AS ready,COUNT(*)::int AS count
      FROM "Case" c JOIN "Client" customer ON customer.id=c."clientId" AND customer."organizationId"=c."organizationId"
      WHERE c."organizationId"=${org} AND c."createdAt">=(${from.toISOString()}::timestamptz AT TIME ZONE 'UTC') AND c."createdAt"<(${to.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      AND (c."serviceId" IS NULL OR EXISTS (SELECT 1 FROM "Service" s WHERE s.id=c."serviceId" AND s."organizationId"=c."organizationId"))
      GROUP BY 1,2`)
  const tasks=await tx.$queryRaw<{open:boolean;overdue:boolean;count:number}[]>(Prisma.sql`
    SELECT (t.status<>'done') AS open,(t.status<>'done' AND t."dueDate"<(${asOf.toISOString()}::timestamptz AT TIME ZONE 'UTC')) IS TRUE AS overdue,COUNT(*)::int AS count
      FROM "Task" t WHERE t."organizationId"=${org} AND t."createdAt">=(${from.toISOString()}::timestamptz AT TIME ZONE 'UTC') AND t."createdAt"<(${to.toISOString()}::timestamptz AT TIME ZONE 'UTC') GROUP BY 1,2`)
  const total=leads.reduce((n,row)=>n+row.count,0), converted=leads.filter(row=>row.converted).reduce((n,row)=>n+row.count,0)
  const active=cases.filter(row=>row.active).reduce((n,row)=>n+row.count,0),ready=cases.filter(row=>row.active&&row.ready).reduce((n,row)=>n+row.count,0)
  const group=(key:'source'|'status',codes:readonly string[])=>Object.fromEntries(codes.map(code=>[code,leads.filter(row=>row[key]===code).reduce((n,row)=>n+row.count,0)]))
  const metrics:Record<Metric,Result>={
    leads_created:numeric(total),leads_by_source:total?{state:'value',value:group('source',SOURCES)}:unavailable(),
    leads_by_status:total?{state:'value',value:group('status',STATUSES)}:unavailable(),
    lead_conversion:total?{state:'value',value:{converted,cohort:total,rate:converted/total}}:unavailable(),
    clients_created:numeric(clients.reduce((n,row)=>n+row.count,0)),cases_active:numeric(active),
    documents_ready:active?{state:'value',value:{ready,active,rate:ready/active}}:unavailable(),
    tasks_open:numeric(tasks.filter(row=>row.open).reduce((n,row)=>n+row.count,0)),
    tasks_overdue:numeric(tasks.filter(row=>row.overdue).reduce((n,row)=>n+row.count,0)),
  }
  // Suppress the whole family if ANY hidden atomic cell is small. This includes
  // complements (not converted, not ready, not overdue), preventing subtraction
  // from a visible total or from separately requested metrics.
  if(unsafeCells(leads))for(const id of ['leads_created','leads_by_source','leads_by_status','lead_conversion'] as const)metrics[id]=suppressed()
  if(unsafeCells(clients))metrics.clients_created=suppressed()
  if(unsafeCells(cases))for(const id of ['cases_active','documents_ready'] as const)metrics[id]=suppressed()
  if(unsafeCells(tasks))for(const id of ['tasks_open','tasks_overdue'] as const)metrics[id]=suppressed()
  return {version:'1' as const,asOf:asOf.toISOString(),metrics:Object.fromEntries(METRICS.map(id=>[id,metrics[id]])) as Record<Metric,Result>}
}

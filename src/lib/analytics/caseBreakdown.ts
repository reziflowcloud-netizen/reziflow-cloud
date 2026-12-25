import { numeric, suppressed, unsafeCells, type Result } from './policy.ts'

// Publisher-only input, grouped inside one tenant snapshot. Map tenant labels
// to approved codes before calling. Never use free text in a public result.
export const caseStatuses = ['new','in_progress','waiting_documents','decision','refused','archived','other'] as const
export const caseServices = ['temporary_residence','permanent_residence','eu_long_term','citizenship','work_permit','unassigned','other'] as const
type Cell = {
  organizationId:string
  month:string
  status:typeof caseStatuses[number]
  service:typeof caseServices[number]
  active:boolean
  ready:boolean
  count:number
}

function count(rows:readonly Cell[]) {
  const n=rows.reduce((total,row)=>total+row.count,0)
  if(!Number.isSafeInteger(n)) throw new Error('Invalid case count')
  return n
}

function distribution(rows:readonly Cell[], key:'status'|'service', codes:readonly string[]):Result {
  const value=Object.fromEntries(codes.map(code=>[code,count(rows.filter(row=>row[key]===code))]))
  return {state:rows.length?'value':'zero',value}
}

// One complete partition per immutable release, including the complement.
// Call only after successful source reads. Cross-release checks remain the
// publisher's responsibility. This helper never reads or publishes data.
export function caseBreakdown(org:string, months:readonly string[], cells:readonly Cell[]) {
  const window=new Set(months)
  if(!org || !months.length || months.length>12 || window.size!==months.length ||
     months.some(m=>!/^\d{4}-(0[1-9]|1[0-2])$/.test(m))) throw new Error('Invalid case scope')
  for(const row of cells) {
    if(row.organizationId!==org || !(window.has(row.month)||row.month==='outside') ||
       !caseStatuses.includes(row.status) || !caseServices.includes(row.service) ||
       typeof row.active!=='boolean'||typeof row.ready!=='boolean'||
       !Number.isSafeInteger(row.count)||row.count<=0) throw new Error('Invalid case cell')
  }
  // Preserve the existing month × active × ready boundary, including outside.
  // Never publish both marginals if the joint refinement has a small cell.
  const groups=new Map<string,number>()
  for(const row of cells) {
    const key=JSON.stringify([row.month,row.active,row.ready])
    groups.set(key,(groups.get(key)??0)+row.count)
  }
  const hideTotals=unsafeCells(Array.from(groups.values(),count=>({count})))
  const hideDetails=hideTotals||unsafeCells(cells)
  const summarize=(rows:readonly Cell[])=>({
    total:hideTotals?suppressed():numeric(count(rows)),
    active:hideTotals?suppressed():numeric(count(rows.filter(row=>row.active))),
    closed:hideTotals?suppressed():numeric(count(rows.filter(row=>!row.active))),
    byStatus:hideDetails?suppressed():distribution(rows,'status',caseStatuses),
    byService:hideDetails?suppressed():distribution(rows,'service',caseServices),
  })
  return {
    atRelease:summarize(cells),
    createdByMonth:Object.fromEntries(months.map(m=>[m,summarize(cells.filter(r=>r.month===m))])),
  }
}

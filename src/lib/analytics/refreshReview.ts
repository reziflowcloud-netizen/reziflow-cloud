// Offline review helpers ONLY. No runtime import, scheduler, CRM write or release
// activation path. A mathematical candidate pass is never publication approval.
export type Review={mathematicalAdmission:'pass'|'refuse';readyForPublication:false;reason:string}
const result=(pass:boolean,reason:string):Review=>({mathematicalAdmission:pass?'pass':'refuse',readyForPublication:false,reason})
const small=(n:number)=>n>0&&n<5
const month=(s:string)=>/^\d{4}-(0[1-9]|1[0-2])$/.test(s)

export function reviewDisjointFlow(input:{metric:string;month:string;count:number;previousMonths:string[];legacyComplete:boolean;immutableCreationCohort:boolean;crossFamilyReview:boolean;closedMonth:boolean}):Review{
  if(input.metric!=='leads_created'||!month(input.month)||!Number.isSafeInteger(input.count)||input.count<0||input.previousMonths.length>120||input.previousMonths.some(x=>!month(x)))return result(false,'CONTRACT_OR_BOUND_REFUSED')
  if(!input.legacyComplete||!input.immutableCreationCohort||!input.crossFamilyReview||!input.closedMonth)return result(false,'PROOF_OBLIGATION_MISSING')
  if(input.previousMonths.some(x=>x>=input.month))return result(false,'OVERLAPPING_OR_REISSUED_COHORT')
  return result(!small(input.count),small(input.count)?'SUPPRESS_WHOLE_FLOW':'DISJOINT_CREATION_FLOW_CANDIDATE')
}

export function reviewStockTrajectories(input:{privacyUnit:string;identityKeyUnchanged:boolean;legacyComplete:boolean;previousColumns:number;columns:number;rows:{identity:string;membership:boolean[]}[];priorRows?:{identity:string;membership:boolean[]}[]}):Review{
  const {rows,columns,previousColumns}=input
  if(input.privacyUnit!=='record'||!input.identityKeyUnchanged||!input.legacyComplete)return result(false,'IDENTITY_UNIT_OR_LEGACY_REFUSED')
  if(!Number.isInteger(columns)||columns<1||columns>12||!Number.isInteger(previousColumns)||previousColumns<0||previousColumns>=columns||rows.length>100000)return result(false,'CONTRACT_OR_BOUND_REFUSED')
  const identities=new Set<string>(),atoms=new Map<string,number>(),totals=Array(columns).fill(0) as number[]
  for(const row of rows){
    if(!/^[a-f0-9]{64}$/.test(row.identity)||identities.has(row.identity)||row.membership.length!==columns||row.membership.some(x=>typeof x!=='boolean'))return result(false,'INVALID_TRAJECTORY')
    identities.add(row.identity)
    const key=row.membership.map(Number).join('');atoms.set(key,(atoms.get(key)||0)+1)
    row.membership.forEach((v,i)=>{if(v)totals[i]++})
  }
  if(previousColumns){
    if(!input.priorRows||input.priorRows.length>100000)return result(false,'BASELINE_PROVENANCE_MISSING')
    const current=new Map(rows.map(r=>[r.identity,r]))
    for(const old of input.priorRows){const row=current.get(old.identity);if(!row||old.membership.length!==previousColumns||old.membership.some((x,i)=>x!==row.membership[i]))return result(false,'HISTORY_REWRITE_OR_TOMBSTONE_MISSING')}
    const oldIds=new Set(input.priorRows.map(r=>r.identity))
    if(oldIds.size!==input.priorRows.length||rows.some(r=>!oldIds.has(r.identity)&&r.membership.slice(0,previousColumns).some(Boolean)))return result(false,'FABRICATED_PRIOR_MEMBERSHIP')
  }
  if(Array.from(atoms.values()).some(small))return result(false,'SMALL_COMPLETE_HISTORY_ATOM')
  for(let i=0;i<columns;i++)for(let j=0;j<i;j++)if(small(Math.abs(totals[i]-totals[j])))return result(false,'SMALL_OBSERVABLE_NET_DIFFERENCE')
  return result(true,'BOUNDED_RECORD_TRAJECTORY_CANDIDATE_NOT_PERSON_LEVEL_PROOF')
}

import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {reviewDisjointFlow,reviewStockTrajectories} from '../src/lib/analytics/refreshReview.ts'
const id=n=>createHash('sha256').update('synthetic-'+n).digest('hex')
const flow={metric:'leads_created',month:'2026-11',count:5,previousMonths:['2026-10'],legacyComplete:true,immutableCreationCohort:true,crossFamilyReview:true,closedMonth:true}
test('disjoint new closed creation flow only; no mutable stocks, totals, overlap or lowered k',()=>{
  assert.equal(reviewDisjointFlow(flow).mathematicalAdmission,'pass')
  for(const count of [1,2,3,4])assert.equal(reviewDisjointFlow({...flow,count}).mathematicalAdmission,'refuse')
  assert.equal(reviewDisjointFlow({...flow,count:0}).mathematicalAdmission,'pass')
  for(const metric of ['current_cases_active','lead_conversion','summary','cumulative_leads'])assert.equal(reviewDisjointFlow({...flow,metric}).mathematicalAdmission,'refuse')
  assert.equal(reviewDisjointFlow({...flow,previousMonths:['2026-11']}).mathematicalAdmission,'refuse')
  for(const key of ['legacyComplete','immutableCreationCohort','crossFamilyReview','closedMonth'])assert.equal(reviewDisjointFlow({...flow,[key]:false}).mathematicalAdmission,'refuse')
  assert.equal(reviewDisjointFlow(flow).readyForPublication,false)
})
const base=(rows,previousColumns=0)=>({privacyUnit:'record',identityKeyUnchanged:true,legacyComplete:true,previousColumns,columns:rows[0]?.membership.length||1,rows})
test('one change in organization of five refuses; five identical changes in ten may pass only offline',()=>{
  const rows=Array.from({length:5},(_,i)=>({identity:id(i),membership:[true,i!==0]}))
  assert.equal(reviewStockTrajectories(base(rows)).reason,'SMALL_COMPLETE_HISTORY_ATOM')
  const safe=Array.from({length:10},(_,i)=>({identity:id(i),membership:[true,i>=5]}))
  assert.equal(reviewStockTrajectories(base(safe)).mathematicalAdmission,'pass')
  assert.equal(reviewStockTrajectories(base(safe)).readyForPublication,false)
})
test('all epochs jointly catch a nonadjacent intersection hidden by safe pairwise margins',()=>{
  // Pairwise patterns each have >=5; a complete three-column atom has only1.
  const rows=[];let n=0
  for(const [pattern,count] of [['000',1],['001',5],['010',5],['011',5],['100',5],['101',5],['110',5],['111',5]])for(let i=0;i<count;i++)rows.push({identity:id(n++),membership:[...pattern].map(x=>x==='1')})
  assert.equal(reviewStockTrajectories(base(rows)).reason,'SMALL_COMPLETE_HISTORY_ATOM')
})
test('large changed groups can still expose a small net difference',()=>{
  const rows=Array.from({length:11},(_,i)=>({identity:id(i),membership:i<5?[true,false]:[false,true]}))
  assert.equal(reviewStockTrajectories(base(rows)).reason,'SMALL_OBSERVABLE_NET_DIFFERENCE')
})
test('legacy aggregates cannot invent identity histories, discard deleted rows or reset keys',()=>{
  const rows=Array.from({length:10},(_,i)=>({identity:id(i),membership:[true,i>=5]})),input={...base(rows,1),priorRows:rows.map(r=>({identity:r.identity,membership:[true]}))}
  assert.equal(reviewStockTrajectories(input).mathematicalAdmission,'pass')
  assert.equal(reviewStockTrajectories({...input,priorRows:undefined}).reason,'BASELINE_PROVENANCE_MISSING')
  assert.equal(reviewStockTrajectories({...input,rows:rows.slice(1)}).reason,'HISTORY_REWRITE_OR_TOMBSTONE_MISSING')
  assert.equal(reviewStockTrajectories({...input,legacyComplete:false}).reason,'IDENTITY_UNIT_OR_LEGACY_REFUSED')
  assert.equal(reviewStockTrajectories({...input,identityKeyUnchanged:false}).reason,'IDENTITY_UNIT_OR_LEGACY_REFUSED')
  assert.equal(reviewStockTrajectories({...input,privacyUnit:'person'}).reason,'IDENTITY_UNIT_OR_LEGACY_REFUSED')
})
test('bounded horizon, duplicate identities and fabricated past membership refuse',()=>{
  assert.equal(reviewStockTrajectories({...base([]),columns:13}).reason,'CONTRACT_OR_BOUND_REFUSED')
  const row={identity:id(1),membership:[true]}
  assert.equal(reviewStockTrajectories(base([row,row])).reason,'INVALID_TRAJECTORY')
  const rows=Array.from({length:5},(_,i)=>({identity:id(i),membership:[true,true]}))
  assert.equal(reviewStockTrajectories({...base(rows,1),priorRows:[]}).reason,'FABRICATED_PRIOR_MEMBERSHIP')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {reviewCases} from '../serving/review/caseProjection.mjs'
import {summaryOutput,servingCatalog,servingSummary} from '../src/lib/mcp/schemas.mjs'
import {catalogFor,summaryFor,validateProjection} from '../serving/ledger.mjs'
import {digest} from '../serving/protocol.mjs'
const key=randomBytes(32),org='fixture-A',month='2026-11'
const rows=(n,offset=0)=>Array.from({length:n},(_,i)=>({id:String(i+offset),month,active:true,ready:false,status:'new',service:'work_permit'}))
const review=(data,past=[],extra={})=>reviewCases({rows:data,org,key,months:[month],asOf:new Date(Date.UTC(2026,11,past.length+3)).toISOString(),
  history:past.map(item=>item.privateReview),pins:past.map(item=>item.pin),...extra})
test('rejects new singleton, removal, one changed status and equal-count replacements',()=>{
  const base=review(rows(10))
  for(const sample of [rows(11),rows(9),rows(10,1),[...rows(9),{...rows(1,9)[0],status:'in_progress'}]])
    assert.throws(()=>review(sample,[base]),/CASE_REVIEW_REQUIRED/)
  assert.equal(review(rows(15),[base]).readyForPublication,false)
})
test('all prior releases, including tombstones, must be available and authentic',()=>{
  const first=review(rows(10)),second=review(rows(15),[first])
  for(const override of [{org:'B'},{key:randomBytes(32)},{history:[]},{pins:[]},{history:[{},second.privateReview]}])
    assert.throws(()=>review(rows(15),[first,second],override))
  assert.throws(()=>review(rows(15),[second]))
  // Both adjacent transitions are k-safe. The intersection with the first cohort is not.
  assert.throws(()=>review(rows(10,1),[first,second]))
  assert.doesNotThrow(()=>review(rows(10,5),[first,second]))
})
test('small observable net changes rejected even with safe trajectory groups',()=>{
  assert.throws(()=>review(rows(11,5),[review(rows(10))]))
})
const old=summaryOutput.parse({schemaVersion:'2',month,timezone:'Europe/Warsaw',from:'2026-10-31T23:00:00.000Z',
  toExclusive:'2026-11-30T23:00:00.000Z',asOf:'2026-12-01T10:00:00.000Z',
  populations:{monthly:'records_created_in_selected_month_with_state_at_asOf',current:'all_records_existing_at_asOf;frozen_inventory;not_historical_organization_snapshot'},
  privacy:{minimumCell:5,policyVersion:'2',release:'immutable_organization_bundle',limitations:'joint_month_and_outside_window_complement_suppression;not_formal_differential_privacy;no_automatic_refresh'},
  metrics:{cases_active:{state:'value',value:10},current_cases_active:{state:'value',value:10}}})
const checked=payload=>validateProjection([{payload}],{pin:{organizationId:org},release:digest(['synthetic',org,summaryOutput.parse(payload)])})
test('legacy payload remains immutable, missing period or missing breakdown never becomes zero',()=>{
  const hash=digest(old)
  const cat=servingCatalog.parse(catalogFor(checked(old)))
  assert.equal(cat.coverage.caseBreakdown,'legacy_release_missing_case_breakdown')
  assert.deepEqual(cat.coverage.availablePeriods,[month])
  const missing=servingSummary.parse(summaryFor(checked(old),{month:'2026-10',metric:'summary'}))
  assert.deepEqual(missing.metrics,{})
  assert.equal(missing.periodState,'period_not_in_release')
  assert.ok(!('cases' in missing))
  const one=servingSummary.parse(summaryFor(checked(old),{month,metric:'cases_active'}))
  assert.deepEqual(Object.keys(one.metrics),['cases_active'])
  assert.equal(digest(old),hash)
})
test('rejects unapproved dimensions, impossible totals and small service counts independently of digest',()=>{
  const {counts}=review(rows(10))
  const next={...old,cases:{atRelease:counts.atRelease,createdInMonth:counts.createdByMonth[month]}}
  assert.equal(checked(next).cases.atRelease.active.value,10)
  for(const mutate of [x=>x.total.value++,x=>x.byService.value.unknown=0,x=>x.byService.value.work_permit=1,x=>x.closed.state='value']){
    const bad=structuredClone(next)
    mutate(bad.cases.atRelease)
    assert.throws(()=>checked(bad))
  }
})
test('distinct explicit reasons for unsafe details and totals',()=>{
  for(const [sample,expected] of [[rows(4),'suppressed_k5'],[[...rows(9),{...rows(1,9)[0],service:'other'}],'detail_suppressed_k5']]){
    const {counts}=review(sample)
    assert.equal(catalogFor({...old,cases:{atRelease:counts.atRelease}}).coverage.caseBreakdown,expected)
  }
})

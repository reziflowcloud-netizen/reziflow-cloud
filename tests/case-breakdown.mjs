import test from 'node:test'
import assert from 'node:assert/strict'
import {caseBreakdown} from '../src/lib/analytics/caseBreakdown.ts'

const cell={organizationId:'A',month:'2026-11',active:true,ready:false,status:'new',service:'work_permit',count:5}
const compile=(...cells)=>caseBreakdown('A',[cell.month],cells)
test('closed cases count in total, outside counts only in inventory',()=>{
  const result=compile(cell,{...cell,active:false,status:'archived',count:6},{...cell,month:'outside',count:7})
  const m=result.createdByMonth[cell.month]
  assert.equal(m.total.value,11)
  assert.equal(m.byStatus.value.archived,6)
  assert.equal(m.byService.value.work_permit,11)
  assert.equal(result.atRelease.total.value,18)
  assert.deepEqual(Object.keys(result.createdByMonth),[cell.month])
})
test('small joint group hides both dimensions, safe parent remains',()=>{
  const r=compile({...cell,count:4},{...cell,status:'other',service:'other',count:6}).atRelease
  assert.equal(r.total.value,10)
  for(const field of [r.byService,r.byStatus]) assert.deepEqual(field,{state:'suppressed',value:null})
})
test('unsafe outside complement suppresses month and inventory',()=>{
  const r=compile(cell,{...cell,month:'outside',count:1})
  assert.equal(r.atRelease.total.state,'suppressed')
  assert.equal(r.createdByMonth[cell.month].total.value,null)
})
test('zero, threshold and suppression are distinct',()=>{
  assert.equal(compile().atRelease.total.state,'zero')
  assert.equal(compile(cell).atRelease.byStatus.value.new,5)
  assert.equal(compile({...cell,count:4}).atRelease.total.state,'suppressed')
})
test('foreign rows, unapproved labels and invalid counts fail closed',()=>{
  for(const patch of [{organizationId:'B'},{status:'__proto__'},{service:'private label'},{month:'2026-12'},{count:-1},{count:1.2}])
    assert.throws(()=>compile({...cell,...patch}))
})
test('no raw source fields in output',()=>{
  assert.equal(JSON.stringify(compile({...cell,notes:'confidential'})).includes('confidential'),false)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { readLeadSelection, writeLeadSelection, toggleLeadSelection } from '../src/lib/leadFilterSelection.ts'
import { matchingLeadListRows, LEAD_NO_REASON } from '../src/lib/leadListFilters.ts'

const now = new Date('2026-12-14T12:00Z')
const empty = { search: '', status: [], statusReason: '', source: [], interest: [], temperature: [], responsible: [], quickFilter: 'all', dateField: 'createdAt', datePreset: 'all', from: '', to: '' }
const rows = [
  { id: 'a', status: 'Open', source: 'manual', serviceInterest: 'Work, family', urgency: 'hot', employeeId: 1, createdAt: now, statusReason: 'Qualified' },
  { id: 'b', status: 'Won', source: 'web', serviceInterest: 'Work, family', urgency: 'warm', employeeId: 2, createdAt: now },
  { id: 'c', status: 'Lost', source: 'manual', serviceInterest: 'Other', urgency: 'cold', employeeId: 3, createdAt: now },
  { id: 'd', status: 'Open', source: 'manual', serviceInterest: 'Other', urgency: 'hot', employeeId: 2, createdAt: now },
]
const ids = filters => matchingLeadListRows(rows, { ...empty, ...filters }, ['Open','Won','Lost'], now).map(row => row.id)
test('OR within each of five selections, AND across selections, empty means unrestricted', () => {
  assert.deepEqual(ids({}), ['a','b','c','d'])
  assert.deepEqual(ids({ status: ['Open','Won'] }), ['a','b','d'])
  assert.deepEqual(ids({ source: ['manual','web'], interest: ['Work, family','Other'], responsible: ['1','2'], temperature: ['hot','warm'], status: ['Open','Won'] }), ['a','b','d'])
  assert.deepEqual(ids({ status: ['Open','Won'], source: ['manual'], interest: ['Work, family'], temperature: ['hot','warm'], responsible: ['1','2'] }), ['a'])
  assert.deepEqual(ids({ responsible: ['2'] }), ['b','d'])
  assert.deepEqual(ids({ responsible: ['999'] }), [])
  assert.deepEqual(ids({ status: ['Open','Won'], statusReason: 'Qualified' }), ['a'])
  assert.deepEqual(ids({ status: ['Open','Won'], statusReason: LEAD_NO_REASON }), ['b','d'])
  assert.deepEqual(ids({ status: ['Open','Won'], datePreset: 'custom', from: '2026-12-15' }), [])
  assert.deepEqual(ids({ status: ['Open','Won'], datePreset: 'custom', dateField: 'lastContact', from: '2026-12-14' }), [])
})
test('legacy single links and repeated query keys round-trip Unicode, commas and duplicates', () => {
  const p = new URLSearchParams('status=Open&source=manual')
  assert.deepEqual(readLeadSelection(p, 'status'), ['Open'])
  for (const key of ['status','source','interest','responsible','temperature']) {
    writeLeadSelection(p, key, ['RU, UA & PL', 'Łódź/Київ', 'RU, UA & PL'])
    assert.deepEqual(readLeadSelection(new URLSearchParams(p.toString()), key), ['RU, UA & PL','Łódź/Київ'])
    writeLeadSelection(p, key, []); assert.deepEqual(readLeadSelection(p,key), [])
  }
  assert.deepEqual(toggleLeadSelection(['Open'], 'Won'), ['Open','Won'])
  assert.deepEqual(toggleLeadSelection(['Open','Won'], 'Open'), ['Won'])
})

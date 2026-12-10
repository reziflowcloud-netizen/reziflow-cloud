import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { EMPTY_MOS_CATALOG, effectiveMosCatalog, legacyMosChoices, mosLabel, SYSTEM_MOS_CATALOG } from '../../src/lib/mosCatalog.ts'
import { documentNameKey } from '../../src/lib/documentChecklistPolicy.ts'

test('all 34 released system storage values and order are retained; all have RU/UA/PL labels', () => {
  // Captured from the released Case Options list before introducing the catalog.
  const expected = JSON.parse(readFileSync(new URL('./original-system-values.json', import.meta.url), 'utf8'))
  assert.equal(expected.length, 34)
  assert.deepEqual(SYSTEM_MOS_CATALOG.map(row => row.value), expected)
  assert.equal(new Set(expected.map(documentNameKey)).size, expected.length)
  for (const id of ['ru', 'uk', 'pl']) assert.ok(SYSTEM_MOS_CATALOG.every(row => row.names[id].length > 0))
  const passport = SYSTEM_MOS_CATALOG[0]
  assert.equal(mosLabel(passport, 'ru'), 'Заграничный паспорт / Paszport zagraniczny')
  assert.equal(mosLabel(passport, 'uk'), 'Закордонний паспорт / Paszport zagraniczny')
  assert.equal(mosLabel(passport, 'pl'), 'Paszport zagraniczny')
})

test('org overlays preserve immutable identity, retained legacy options and service membership', () => {
  const passport = SYSTEM_MOS_CATALOG[0]
  const legacy = [
    { id: 1, type: 'mosDocument', value: passport.value.toUpperCase(), order: 0 },
    { id: 2, type: 'mosDocument', value: 'General legacy form', order: 1 },
    { id: 3, type: 'mosDocument:123', value: 'Service-specific form', order: 0 },
    { id: 4, type: 'mosDocument:123', value: passport.value, order: 1 },
  ]
  const catalog = effectiveMosCatalog({ ...EMPTY_MOS_CATALOG, order: ['legacy:2'],
    overrides: { [passport.id]: { names: { ru: 'RU', uk: 'UA', pl: 'PL' }, hidden: true } } }, legacy)
  assert.equal(catalog.length, 36)
  assert.equal(catalog[0].value, legacy[1].value)
  const hidden = catalog.find(row => row.id === passport.id)
  assert.equal(hidden.value, passport.value)
  assert.equal(mosLabel(hidden, 'uk'), 'UA / PL')
  assert.deepEqual(legacyMosChoices(catalog, legacy, 123).map(row => row.value), [legacy[2].value])
  const general = legacyMosChoices(catalog, legacy, null)
  assert.equal(general.some(row => row.id === hidden.id), false)
  assert.equal(general.some(row => row.value === legacy[2].value), false)
  assert.equal(effectiveMosCatalog(EMPTY_MOS_CATALOG, []).find(row => row.id === passport.id).hidden, false)
})

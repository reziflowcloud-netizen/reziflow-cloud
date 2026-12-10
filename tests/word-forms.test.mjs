import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { posix, resolve } from 'node:path'
import test from 'node:test'
import PizZip from 'pizzip'
import { NextRequest } from 'next/server.js'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const root = resolve(import.meta.dirname, '..')
const organizationId = 'synthetic-a'
const caseId = 'case-a'
const endpoint = '/api/cases/' + caseId + '/generate-document'
const sampleCase = {
  id: caseId, organizationId, assignedToId: 7, caseNumber: 'QA-1',
  client: { firstName: 'Jan', lastName: 'Testowy', birthDate: '1997-08-03T00:00:00.000Z',
    passportSeries: 'XY', passportNumber: '000000', citizenship: 'ukraińskie', addressInPoland: 'ul. Fikcyjna 1, 00-001 Warszawa' },
}

function harness(user, records) {
  const cache = new Map()
  const db = {
    user: { findFirst: async () => ({ role: user?.role, restrictedAccess: user?.role === 'employee' }) },
    case: { findFirst: async ({ where }) => Object.entries(where).every(([key, value]) => sampleCase[key] === value) ? sampleCase : null },
    documentTemplate: {
      findFirst: async ({ where }) => records.find(record => Object.entries(where).every(([key, value]) => record[key] === value)) || null,
      create: async () => assert.fail('Unexpected write'),
    },
    task: { findMany: async () => [] },
  }
  function load(path) {
    const key = posix.normalize(path).replace(/\.ts$/, '')
    if (key === 'src/lib/prisma') return { prisma: db }
    if (key === 'src/lib/auth') return { getUser: async () => user, getOrganizationId: actor => actor.organizationId }
    if (cache.has(key)) return cache.get(key)
    const exports = {}
    cache.set(key, exports)
    const { outputText } = ts.transpileModule(readFileSync(resolve(root, key + '.ts'), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    })
    new Function('require', 'exports', outputText)(id => id.startsWith('@/') ? load('src/' + id.slice(2))
      : id.startsWith('.') ? load(posix.join(posix.dirname(key), id)) : require(id), exports)
    return exports
  }
  const generate = (method, query, values) => load('src/app/api/cases/[id]/generate-document/route')[method](
    new NextRequest('http://127.0.0.1' + endpoint + '?' + query, {
      method, ...(values === undefined ? {} : { body: JSON.stringify(values), headers: { 'Content-Type': 'application/json' } }),
    }), { params: { id: caseId } })
  return { load, generate }
}

function syntheticDocx(tags) {
  const zip = new PizZip()
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
  zip.file('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
    + tags.map(tag => '<w:p><w:r><w:t>{{' + tag + '}}</w:t></w:r></w:p>').join('') + '</w:body></w:document>')
  return zip.generate({ type: 'nodebuffer' })
}

const admin = { id: 8, role: 'admin', organizationId }
const own = { id: 7, role: 'employee', organizationId }
const otherEmployee = { id: 9, role: 'employee', organizationId }
const outsider = { id: 7, role: 'admin', organizationId: 'synthetic-b' }
const { load } = harness(admin, [])
const { WORD_FORM_TYPES, getWordFormFields, getWordFormTags, wordFormDefaults, buildWordFormData } = load('src/lib/wordForms')
const prepared = process.env.LEGALHUB_WORD_FORMS_LOCAL_DIR

function sampleInput(type) {
  const defaults = wordFormDefaults(type, sampleCase.client)
  return Object.fromEntries(getWordFormFields(type).map(field => [
    field.key, defaults[field.key] || ({
      city: 'Warszawa', date: '2024-06-07', repNamePl: 'Janowi Testowemu', repNameUk: 'Івану Тестовому',
      repDocument: 'QA000000', repContactName: 'Jan Testowy', repPostalCity: '00-002 Warszawa',
      repStreet: 'ul. Przykładowa 1', repPhone: '+48 000 000 000', repEmail: 'synthetic@example.test', repDelivery: 'AE:QA-ONLY',
      repGrammar: 'm', voivodePl: 'Mazowieckim', voivodeUk: 'Мазовецьким',
      family1: 'Anna Testowa — dziecko',
      workYear: '2023', taxYear: '2023',
    })[field.key] || (field.kind === 'choice' ? (field.key === 'board' ? 'no' : 'yes') : ''),
  ]))
}

test('prefills only factual CRM fields; missing answers, representative and signing date are never guessed', () => {
  const work = wordFormDefaults('work_declaration', sampleCase.client)
  assert.equal(work.passport, 'XY 000000')
  assert.equal(work.street, 'ul. Fikcyjna 1')
  assert.equal(work.worked, '')
  assert.equal(work.date, '')
  assert.equal(wordFormDefaults('poa_permanent', sampleCase.client).repNamePl, '')
  assert.equal(wordFormDefaults('poa_permanent', { addressInPoland: 'ambiguous address' }).street, '')
  assert.equal(buildWordFormData('work_declaration', { ...sampleInput('work_declaration'), startedWork: '' }), null)
  assert.equal(buildWordFormData('work_declaration', { ...sampleInput('work_declaration'), date: '2025-02-29' }), null)
  assert.equal(buildWordFormData('family_declaration', { ...sampleInput('family_declaration'), dependents: 'no' }), null)
  assert.equal(buildWordFormData('family_declaration', { ...sampleInput('family_declaration'), family1: '' }), null)
  assert.equal(buildWordFormData('family_declaration', { ...sampleInput('family_declaration'), dependents: 'no', family1: '' }).dependents, 'nie mam')
})

for (const { type } of WORD_FORM_TYPES) {
  test('real Docxtemplater generation and layout-part preservation: ' + type, async () => {
    const content = prepared ? readFileSync(resolve(prepared, type + '.docx')) : syntheticDocx(getWordFormTags(type))
    const records = [{ id: 1, organizationId, type, content }]
    const { generate } = harness(own, records)
    const response = await generate('POST', 'templateId=1', sampleInput(type))
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    const output = Buffer.from(await response.arrayBuffer())
    const generated = new PizZip(output)
    const xml = generated.file('word/document.xml').asText()
    assert.doesNotMatch(xml, /\{\{form/)
    for (const value of ['Jan', 'Testowy', '07.06.2024']) assert.ok(xml.includes(value))
    if (type === 'work_declaration') {
      assert.equal((xml.match(/☑/g) || []).length, 7)
      assert.equal((xml.match(/☐/g) || []).length, 7)
    }
    if (type === 'family_declaration') assert.ok(xml.includes('Anna Testowa'))
    if (type.startsWith('poa_') && prepared) {
      assert.match(xml, /Panu|пану/)
      assert.doesNotMatch(generated.file('word/_rels/document.xml.rels').asText(), /mailto:|TargetMode="External"/)
    }
    const original = new PizZip(content)
    for (const name of Object.keys(original.files).filter(name => /^word\/(styles|numbering|theme|fontTable)/.test(name))) {
      assert.deepEqual(generated.file(name).asNodeBuffer(), original.file(name).asNodeBuffer())
    }
    if (prepared) writeFileSync(resolve(prepared, 'sample-' + type + '.docx'), output)
  })
}

test('actual route scopes cases and template IDs, rejects missing choices, keeps legacy GET', async () => {
  const type = 'work_declaration'
  const values = sampleInput(type)
  const content = syntheticDocx(getWordFormTags(type))
  const records = [
    { id: 1, organizationId, type, content },
    { id: 2, organizationId: 'synthetic-b', type, content },
    { id: 3, organizationId, type: 'client_contract', content: syntheticDocx(['client.firstName']) },
    { id: 4, organizationId, type, content: syntheticDocx(['form.date']) },
  ]
  for (const [actor, id, status] of [[null, 1, 401], [outsider, 1, 404], [otherEmployee, 1, 404], [own, 2, 404]]) {
    assert.equal((await harness(actor, records).generate('POST', 'templateId=' + id, values)).status, status)
  }
  const { generate } = harness(admin, records)
  assert.equal((await generate('GET', 'templateId=1')).status, 422)
  assert.equal((await generate('POST', 'templateId=1', { ...values, taxDebt: '' })).status, 422)
  assert.equal((await generate('POST', 'templateId=1', { ...values, city: 'X'.repeat(16_384) })).status, 413)
  assert.equal((await generate('POST', 'templateId=4', values)).status, 422)
  assert.equal((await generate('POST', 'templateId=3', values)).status, 405)
  const legacy = await generate('GET', 'templateId=3')
  assert.equal(legacy.status, 200)
  assert.match(new PizZip(Buffer.from(await legacy.arrayBuffer())).file('word/document.xml').asText(), /Jan/)
})

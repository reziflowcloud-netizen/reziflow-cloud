// Optional local-only UI smoke. Needs a built app, Playwright and private prepared layouts.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { resolve } from 'node:path'
import { PrismaClient } from '@prisma/client'
import { SignJWT } from 'jose'
import { chromium } from 'playwright'
import PizZip from 'pizzip'

const dbUrl = new URL(process.env.LEAD_ASSIGNMENT_QA_URL || 'about:blank')
assert.equal(dbUrl.protocol, 'postgresql:')
assert.equal(dbUrl.hostname, '127.0.0.1')
assert.ok(dbUrl.port && dbUrl.port !== '5432')
assert.equal(dbUrl.pathname, '/lead_assignment_qa')
assert.equal(dbUrl.search + dbUrl.hash, '')
const local = process.env.LEGALHUB_WORD_FORMS_LOCAL_DIR
const evidence = process.env.LEGALHUB_WORD_FORMS_EVIDENCE
assert.ok(local && evidence, 'Private template directory and screenshot directory required')
mkdirSync(evidence, { recursive: true })
const db = new PrismaClient({ datasourceUrl: dbUrl.href })
const secret = 'synthetic-only-word-form-browser-key'
const appEnv = Object.fromEntries(['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'COMSPEC']
  .filter(key => process.env[key]).map(key => [key, process.env[key]]))
let browser, server
try {
  const org = await db.organization.create({ data: { name: 'Synthetic Word Forms', slug: 'synthetic-word-forms' } })
  const user = await db.user.create({ data: {
    name: 'Synthetic Owner', email: 'word-forms@example.test', password: 'no-login', role: 'owner', organizationId: org.id,
  } })
  const client = await db.client.create({ data: {
    firstName: 'Jan', lastName: 'Testowy', citizenship: 'ukraińskie', organizationId: org.id,
    passportSeries: 'XY', passportNumber: '000000', addressInPoland: 'ul. Fikcyjna 1, 00-001 Warszawa',
  } })
  const record = await db.case.create({ data: { clientId: client.id, organizationId: org.id, assignedToId: user.id } })
  const socket = createServer()
  await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve))
  const port = socket.address().port
  await new Promise(resolve => socket.close(resolve))
  const base = 'http://127.0.0.1:' + port
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], {
    windowsHide: true, stdio: 'ignore', env: { ...appEnv, DATABASE_URL: dbUrl.href, DIRECT_URL: dbUrl.href, JWT_SECRET: secret, NEXT_TELEMETRY_DISABLED: '1' },
  })
  const token = await new SignJWT({ id: user.id, role: user.role, name: user.name, organizationId: org.id,
    organizationName: org.name, sessionVersion: user.sessionVersion })
    .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('10m').sign(new TextEncoder().encode(secret))
  let ready = false
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch(base + '/login')).ok) { ready = true; break } } catch {}
    await new Promise(resolve => setTimeout(resolve, 300))
  }
  assert.ok(ready, 'Local Word Forms application failed to start')
  browser = await chromium.launch()
  let uploaded = false
  for (const [lang, width, city, date, button] of [
    ['pl', 1440, 'Miejscowość podpisania', 'Data podpisania', 'Pobierz DOCX'],
    ['ru', 390, 'Город подписания', 'Дата подписания', 'Скачать DOCX'],
    ['uk', 430, 'Місто підписання', 'Дата підписання', 'Завантажити DOCX'],
  ]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true })
    await context.addCookies([{ name: 'auth-token', value: token, url: base }])
    await context.addInitScript(lang => localStorage.setItem('rezi_lang', lang), lang)
    if (!uploaded) {
      for (const [type, name] of [
        ['poa_permanent', 'Pełnomocnictwo — pobyt stały'], ['poa_temporary', 'Pełnomocnictwo — pobyt czasowy'],
        ['poa_eu_resident', 'Pełnomocnictwo — rezydent UE'], ['family_declaration', 'Oświadczenie o rodzinie'],
        ['work_declaration', 'Oświadczenie — praca'],
      ]) {
        const upload = await context.request.post(base + '/api/document-templates', {
          headers: { Origin: base }, multipart: { type, name, file: {
            name: type + '.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            buffer: readFileSync(resolve(local, type + '.docx')),
          } },
        })
        assert.equal(upload.status(), 200, 'Template upload: ' + type)
      }
      uploaded = true
    }
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.name))
    const response = await page.goto(base + '/cases/' + record.id + '?tab=docs')
    assert.equal(response.status(), 200)
    await page.getByRole('button', { name: 'Oświadczenie — praca', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    assert.equal(await dialog.locator('select').count(), 7)
    assert.deepEqual(await dialog.locator('select').evaluateAll(nodes => nodes.map(node => node.value)), Array(7).fill(''))
    assert.equal(await dialog.locator('input').nth(2).inputValue(), 'Jan')
    await dialog.getByLabel(city).fill('Warszawa')
    await dialog.getByLabel(date).fill('2024-06-07')
    assert.equal(await dialog.evaluate(node => node.scrollWidth - node.clientWidth), 0)
    await page.screenshot({ path: resolve(evidence, lang + '-' + width + '.png') })
    for (const input of await dialog.locator('input[inputmode=numeric]').all()) await input.fill('2023')
    for (const select of await dialog.locator('select').all()) await select.selectOption('no')
    const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: button }).click()])
    const xml = new PizZip(readFileSync(await download.path())).file('word/document.xml').asText()
    assert.equal((xml.match(/☑/g) || []).length, 7)
    assert.ok(xml.includes('07.06.2024'))
    assert.deepEqual(errors, [])
    await context.close()
    console.log(`PASS: browser → allowed case → tenant template → DOCX, ${lang}/${width}`)
  }
} finally {
  await browser?.close()
  server?.kill()
  await db.$disconnect()
}

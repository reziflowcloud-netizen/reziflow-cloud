import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'

// Only called by the loopback-only disposable framework browser suite.
export async function checkManualBilling({ browser, context, db, origin, ownerRequest, a, b }) {
  assert.equal(origin, 'http://127.0.0.1:3119')
  const target = new URL(process.env.LEAD_ASSIGNMENT_QA_URL)
  assert.equal(target.hostname, '127.0.0.1')
  assert.ok(target.port && target.port !== '5432')
  assert.equal(target.pathname, '/lead_assignment_qa')
  assert.equal(target.search + target.hash, '')
  assert.ok([a, b].every(org => org.slug.startsWith('framework-')))
  assert.notEqual(a.id, b.id)
  const headers = { Origin: origin }
  const endpoint = id => origin + '/api/organizations/' + id
  const ends = '2035-02-01T00:00:00.000Z'
  const bounded = { expectedBillingVersion:b.updatedAt.toISOString(), plan: 'starter', billingStatus: 'manual', currentPeriodEndsAt: ends, billingLimits: { clients: 2 } }
  const before = await db.organization.findUniqueOrThrow({ where: { id: a.id } })
  const contexts = []
  async function login(role) {
    const password = randomBytes(24).toString('base64url')
    const email = randomUUID() + '@example.test'
    await db.user.create({ data: {
      organizationId: b.id, name: 'Synthetic ' + role, role, email,
      password: await bcrypt.hash(password, 10),
    } })
    const context = await browser.newContext()
    contexts.push(context)
    const result = await context.request.post(origin + '/api/auth/login', { headers, data: { email, password } })
    assert.equal(result.status(), 200)
    return context.request
  }
  try {
    const admin = await login('admin')
    const employee = await login('employee')
    const billing = origin + '/api/billing?organizationId=' + a.id
    assert.equal((await employee.get(billing)).status(), 403)
    assert.equal((await admin.patch(endpoint(a.id), { headers, data: bounded })).status(), 403)

    // The existing framework owner is the system operator. Tenant admins cannot grant themselves a plan.
    assert.equal((await ownerRequest.patch(endpoint(b.id), { headers, data: bounded })).status(), 200)
    const read = () => db.organization.findUniqueOrThrow({where:{id:b.id}})
    const version = (await read()).updatedAt.toISOString()
    assert.equal((await ownerRequest.patch(endpoint(b.id), {headers, data:bounded})).status(),409)
    for (const bad of [{billingStatus:'unknown'}, {currentPeriodEndsAt:'2035-02-31T00:00:00.000Z'}, {billingStatus:'active',currentPeriodEndsAt:null}]) {
      assert.equal((await ownerRequest.patch(endpoint(b.id), {headers,data:{...bounded, expectedBillingVersion:version, ...bad}})).status(),400)
    }
    const page=await context.newPage()
    page.setDefaultTimeout(10000)
    for(const width of [1440,390]) {
      await page.setViewportSize({width,height:840})
      await page.goto(origin+'/settings/organizations')
      await page.getByTestId('payment-'+b.id).click()
      assert.equal(new URL(page.url()).pathname,'/settings/organizations')
      const dialog=page.getByRole('dialog')
      assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true)
      const status = page.getByTestId('payment-status'),period = page.getByTestId('payment-period')
      assert.equal(await status.inputValue(),width===1440?'manual':'active')
      assert.equal(await period.inputValue(),width===1440?'2035-02-01':'2035-03-01')
      await status.selectOption(width===1440?'active':'manual')
      await period.fill(width===1440?'2035-03-01':'2035-02-01')
      const response=page.waitForResponse(r=>r.request().method()==='PATCH' && r.url()===endpoint(b.id))
      await dialog.locator('button[type=submit]').click()
      assert.equal((await response).status(),200)
      await dialog.waitFor({state:'hidden'})
      assert.equal((await read()).plan,'starter')
      assert.equal((await read()).status,'active')
      console.log('MANUAL_UI_PASS',width)
    }
    await page.close()
    const changes = { plan: 'manual', billingStatus: 'active', billingLimits: { clients: null }, currentPeriodEndsAt: null }
    const edit = await admin.patch(endpoint(b.id), { headers, data: changes })
    assert.equal(edit.status(),403)
    const response = await admin.get(billing)
    assert.equal(response.status(), 200)
    const snapshot = await response.json()
    assert.equal(snapshot.organization.id, b.id)
    assert.equal(snapshot.organization.billingStatus, 'manual')
    assert.equal(snapshot.organization.currentPeriodEndsAt, ends)
    assert.equal(snapshot.plan.key, 'starter')
    assert.deepEqual(snapshot.plan.limits, { users: 3, clients: 2, cases: 100, leads: 100 })
    assert.equal(snapshot.usage.clients, 1)
    assert.equal(snapshot.usage.users, 2)
    assert.deepEqual(snapshot.customLimitKeys, ['clients'])

    const clients = origin + '/api/clients'
    const data = { firstName: 'Synthetic', lastName: 'Bounded', organizationId: a.id }
    const created = await admin.post(clients, { headers, data })
    assert.equal(created.status(), 200)
    assert.equal((await created.json()).organizationId, b.id)
    const denied = await admin.post(clients, { headers, data })
    assert.equal(denied.status(), 402)
    const failure = await denied.json()
    assert.equal(failure.code, 'BILLING_LIMIT_REACHED')
    assert.equal(failure.metric, 'clients')
    assert.equal(failure.used, 2)
    assert.equal(failure.limit, 2)
    assert.equal(await db.client.count({ where: { organizationId: b.id } }), 2)
    assert.equal(await db.client.count({ where: { organizationId: a.id } }), 0)
    assert.deepEqual(await db.organization.findUniqueOrThrow({ where: { id: a.id } }), before)
    assert.equal((await db.organization.findUniqueOrThrow({ where: { id: b.id } })).billingProvider, 'manual')
    const external=await db.organization.update({where:{id:b.id},data:{billingProvider:'external-test'}})
    assert.equal((await ownerRequest.patch(endpoint(b.id),{headers,data:{...bounded,expectedBillingVersion:external.updatedAt.toISOString()}})).status(),409)
    await db.organization.update({where:{id:b.id},data:{billingProvider:'manual'}})
    console.log('MANUAL_BILLING_PASS operator assignment, tenant limits, role refusal, isolated counts, at-limit success, over-limit 402')
  } finally {
    await Promise.all(contexts.map(context => context.close()))
  }
}

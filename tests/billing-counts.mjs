import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'

// Use the same transaction interface as the handlers. Fail on any global DB access.
const source = readFileSync('src/lib/billing.ts', 'utf8')
  .replace("import { prisma } from '@/lib/prisma'", 'const prisma = null')
const billing = await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source)).toString('base64'))
const org = 'synthetic-A'
for (const metric of ['users', 'leads', 'clients', 'cases']) {
  test(metric + ' checks one scoped count and preserves overrides', async () => {
    const calls = []
    const billingLimits = { [metric]: 8 }
    const db = { organization: { findUnique: async ({where}) => {
      assert.deepEqual(where, {id: org})
      return {plan: 'free', settings: { billingLimits }}
    }}}
    for (const entity of ['user', 'lead', 'client', 'case']) {
      db[entity] = { count: async ({where}) => {
        calls.push(entity)
        assert.deepEqual(where, entity === 'case' ? billing.activeCasesWhere(org) : {organizationId: org})
        return 6
      }}
    }
    await billing.assertBillingLimit(org, metric, 2, db)
    await assert.rejects(billing.assertBillingLimit(org, metric, 3, db),
      {code: 'BILLING_LIMIT_REACHED', used: 6, limit: 8, requested: 3, metric})
    billingLimits[metric] = null
    await billing.assertBillingLimit(org, metric, 9, db)
    assert.deepEqual(calls, [metric.slice(0,-1), metric.slice(0,-1)])
    const snapshot = await billing.getBillingSnapshot(org, db)
    assert.deepEqual(snapshot.usage, {users:6, clients:6, cases:6, leads:6})
    assert.equal(calls.length, 6)
    db.organization.findUnique = async () => null
    await assert.rejects(billing.assertBillingLimit(org, metric, 1, db), /Organization not found/)
  })
}

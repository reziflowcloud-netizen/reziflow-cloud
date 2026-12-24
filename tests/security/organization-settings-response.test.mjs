import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

// Load the real handlers. Only session and database access are synthetic.
const fixtures = {
  '@/lib/auth': `export const getUser = async () => ({role:'admin', organizationId:'fixture-a'})
    export const getOrganizationId = user => user.organizationId`,
  '@/lib/prisma': `export const prisma = {
    organization: { findUnique: async ({where}) => {
      if (where.id !== 'fixture-a') throw Error('Unexpected read target')
      return {settings:{leadWebhookKey:'private-fixture', nested:{token:'hidden'}}}
    }},
    $queryRaw: async (_, patch, id) => {
      if (id !== 'fixture-a' || patch !== '{"mosEmailFieldEnabled":true}') throw Error('Unexpected patch')
      return [{settings:{...JSON.parse(patch), tutorialVideosEnabled:true,
        accessToken:'hidden', nested:{password:'private-fixture'}}}]
    }
  }`,
}
const hooks = registerHooks({
  resolve(id, context, next) {
    if (id === 'next/server') return next('next/server.js', context)
    if (!Object.hasOwn(fixtures, id)) return next(id, context)
    return {shortCircuit:true, url:'data:text/javascript,'+encodeURIComponent(fixtures[id])}
  },
})
const {GET, PATCH} = await import('../../src/app/api/organization-settings/route.ts')
hooks.deregister()

test('GET and PATCH expose only allowed settings, including concurrent values returned by the DB', async () => {
  const defaults = {mosAutoRemindersEnabled:true, mosEmailFieldEnabled:false,
    tutorialVideosEnabled:false, quickStartEnabled:true}
  const read = await GET()
  assert.equal(read.status, 200)
  assert.deepEqual(await read.json(), {settings:defaults, canManage:true})
  const updated = await PATCH(new Request('https://fixture.invalid', {
    method:'PATCH', body:JSON.stringify({settings:{mosEmailFieldEnabled:true, accessToken:'ignore'}})
  }))
  assert.equal(updated.status, 200)
  assert.deepEqual(await updated.json(), {settings:{...defaults, mosEmailFieldEnabled:true, tutorialVideosEnabled:true}})
})

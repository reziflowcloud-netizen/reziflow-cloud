import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inspectClientSource} from './crm-client-source-graph.mjs'
const scan = text => inspectClientSource('fixture.ts',text,s=>s==='@/lib/prisma'?'singleton.ts':undefined)
test('literal dynamic imports and reexports reach the shared module',()=>{
  assert.deepEqual([...scan("const db=await import('@/lib/prisma'); export {prisma} from '@/lib/prisma'").edges],['singleton.ts'])
})
test('computed imports and unresolved local modules cannot silently disappear',()=>{
  assert.deepEqual([...scan("import(moduleName); require('./missing')").unclassified].sort(),['computed-module','unresolved-local-module'])
})
test('aliased client construction and bracket URL access are inventoried',()=>{
  assert.deepEqual([...scan("import {PrismaClient as Client} from '@prisma/client'; new Client(); process.env['DATABASE_URL']").signals].sort(),['PrismaClient','url-reference'])
})
test('type-only imports do not introduce runtime edges',()=>{
  assert.equal(scan("import type {PrismaClient} from '@/lib/prisma'; export type {PrismaClient} from './missing'").edges.size,0)
})
test('unknown environment lookup remains explicitly unclassified',()=>{
  assert.deepEqual([...scan('process.env[name]').unclassified],['computed-environment-key'])
})

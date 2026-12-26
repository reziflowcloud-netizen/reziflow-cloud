import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,lstatSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {verifyStage} from './verify.mjs'

// Only mutate a fresh synthetic stage. Never write into a real package.
const root=resolve(process.argv[2])
assert(!existsSync(join(root,'.git')))
const marker=join(root,'isolated-fixture')
assert.equal(readFileSync(marker,'utf8'),'synthetic')
verifyStage(root,false)
for(const name of [
  'crm/src/app/bridge/route.js','crm/src/lib/consent97.mjs','crm/src/middleware.ts',
  'crm/src/lib/sharedDemo.ts','crm/src/app/api/cases/[id]/route.ts',
  'authority/.vercel/output/functions/lh-authority.func/index.mjs',
  'mcp/.vercel/output/functions/lh-mcp.func/index.mjs',
  'mcp/.vercel/output/functions/lh-mcp.func/entry.mjs'
]){
  const file=join(root,name)
  assert(lstatSync(file).isFile())
  const original=readFileSync(file)
  try{
    writeFileSync(file,Buffer.concat([original,Buffer.from(' drift')]))
    assert.throws(()=>verifyStage(root,false),assert.AssertionError,name)
  }finally{writeFileSync(file,original)}
}
verifyStage(root,false)
console.log('PILOT_NEGATIVE_DRIFT_AND_RESTORE_PASS')

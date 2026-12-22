import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,readdir} from 'node:fs/promises'
import {stageHostedTlsCanary} from '../scripts/security/stage-hosted-tls-canary.mjs'
test('Git transport refuses Production or mismatched public provider revision',async()=>{
  const oldEnv=process.env.VERCEL_ENV,oldSha=process.env.VERCEL_GIT_COMMIT_SHA
  try{
    process.env.VERCEL_ENV='production';await assert.rejects(stageHostedTlsCanary(),/REFUSED/)
    process.env.VERCEL_ENV='preview';process.env.VERCEL_GIT_COMMIT_SHA='0'.repeat(40)
    await assert.rejects(stageHostedTlsCanary(),/REFUSED/)
  }finally{
    if(oldEnv===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=oldEnv
    if(oldSha===undefined)delete process.env.VERCEL_GIT_COMMIT_SHA;else process.env.VERCEL_GIT_COMMIT_SHA=oldSha
  }
})
test('Git build emits one standalone function and refuses output reuse',async()=>{
  const result=await stageHostedTlsCanary()
  assert.equal(result.event,'HOSTED_CANARY_GIT_BUILD_PASS')
  assert.deepEqual(await readdir('.vercel/output/functions'),['tls-readiness.func'])
  const config=JSON.parse(await readFile('.vercel/output/config.json'))
  assert.equal(config.version,3);assert.equal(config.routes.at(-1).status,404)
  const receipt=JSON.parse(await readFile('.vercel/output/functions/tls-readiness.func/canary-source-receipt.json'))
  assert.equal(receipt.sourceRevision,result.sourceRevision)
  assert.equal(receipt.credentialsIncluded,false)
  await assert.rejects(stageHostedTlsCanary(),/REFUSED/)
})

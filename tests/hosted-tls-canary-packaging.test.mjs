import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID,createHash} from 'node:crypto'
import {readFile,readdir} from 'node:fs/promises'
import path from 'node:path'
import {createRequire} from 'node:module'
import {allowedCanaryFile,buildHostedTlsCanary} from '../scripts/security/build-hosted-tls-canary.mjs'
const require=createRequire(import.meta.url)
test('allowlist excludes secrets, app code, traversal and unrelated dependencies',()=>{
  for(const name of ['.env','node_modules/@prisma/client/.env','node_modules/@prisma/client/keys.dpapi','node_modules/@prisma/client/private-key.pem','src/lib/prisma.ts','../package.json','node_modules/other/index.js','work/keys.dpapi','tests/fixtures/private/file'])assert.equal(allowedCanaryFile(name),false,name)
  assert.equal(allowedCanaryFile('node_modules/.prisma/client/index.js'),true)
})
test('output name cannot escape work or target an existing general directory',async()=>{
  for(const name of ['../escape','C:/outside','hosted-tls-canary-../x','output'])await assert.rejects(buildHostedTlsCanary(name),/REFUSED/)
})
test('exclusive offline package contains one inactive function, pinned traced files and fixed fallback',async()=>{
  const name='hosted-tls-canary-test-'+randomUUID(), result=await buildHostedTlsCanary(name)
  assert.equal(result.event,'HOSTED_CANARY_PACKAGE_PASS')
  await assert.rejects(buildHostedTlsCanary(name))
  const root=path.resolve('work',name),out=path.join(root,'.vercel/output'),fn=path.join(out,'functions/tls-readiness.func')
  assert.deepEqual(await readdir(path.join(out,'functions')),['tls-readiness.func'])
  const config=JSON.parse(await readFile(path.join(out,'config.json')))
  assert.deepEqual(config,{version:3,routes:[{src:'^/tls-readiness$',dest:'/tls-readiness'},{src:'^/.*$',status:404}]})
  const vc=JSON.parse(await readFile(path.join(fn,'.vc-config.json')))
  assert.equal(vc.runtime,'nodejs24.x');assert.equal(vc.environment,undefined)
  const receipt=JSON.parse(await readFile(path.join(fn,'canary-source-receipt.json')))
  assert.equal(receipt.sourceRevision,result.sourceRevision)
  for(const [file,digest]of Object.entries(receipt.files)){
    assert.ok(allowedCanaryFile(file));assert.equal(createHash('sha256').update(await readFile(path.join(fn,file))).digest('hex'),digest)
  }
  const client=require(path.join(fn,'node_modules/@prisma/client'))
  assert.equal(client.Prisma.prismaVersion.client,'5.22.0')
  const handler=require(path.join(fn,vc.handler)),saved=process.env.VERCEL_ENV
  process.env.VERCEL_ENV='production'
  const response={headers:{},setHeader(k,v){this.headers[k]=v},end(body){this.body=body}}
  try{
    await handler({method:'GET',url:'/tls-readiness',headers:{},on(){throw Error('must not read request body')}},response)
    assert.equal(response.statusCode,404);assert.deepEqual(JSON.parse(response.body),{event:'TLS_READINESS_DISABLED'})
  }finally{if(saved===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=saved}
})

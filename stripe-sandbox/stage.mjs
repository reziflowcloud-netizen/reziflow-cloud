import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync,copyFileSync,existsSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const source=readFileSync('../src/lib/stripeLifecycle.ts','utf8').replace(/\r\n/g,'\n')
assert.equal(createHash('sha256').update(source).digest('hex'),'541d547cc749fad0cf3ec1a3ac4d8832eba6e2fa9643e6f829e34bfb04267370')
// Use #93's exact validation and CAS transaction. Do not copy its HTTP or local QA entry points.
const core=source.slice(0,source.indexOf('async function worker('))+
  source.slice(source.indexOf('async function processEvent('),source.indexOf('export function lifecycleEndpoint('))+
  '\nexport {verify,project,processEvent,Invalid,reconcile,resolve}\n'
assert(!existsSync('bundle'),'Use an empty staging directory in a fresh checkout')
mkdirSync('bundle/api',{recursive:true})
mkdirSync('bundle/lib')
writeFileSync('bundle/lib/core.js',stripTypeScriptTypes(core))
for(const file of ['package-lock.json','vercel.json','api/stripe.js','api/reconcile.js','lib/store.js','lib/service.js','lib/runtime.js']){
  copyFileSync(file,'bundle/'+file)
}
const {scripts,...pkg}=JSON.parse(readFileSync('package.json'))
writeFileSync('bundle/package.json',JSON.stringify(pkg,null,2))
console.log('SANDBOX_ONLY_PACKAGE_PASS')

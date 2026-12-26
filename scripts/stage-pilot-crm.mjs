/** Offline packaging only. Never copy a deployment environment or modify a checkout. */
import {pins,verifyCrm} from './pilot/verify.mjs'
import {candidateSource} from './pilot/candidate.mjs'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const [mode,dir,artifact,...extra]=process.argv.slice(2)
assert(dir&&!extra.length)
const source=mode==='verify'?pins:candidateSource(mode==='released')

const root=resolve(dir)
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const files={
  'src/app/bridge/route.js':pins.route,
  'src/lib/consent97.mjs':source.adapter
}
function verified(base){
  return Object.entries(files).map(([name,digest])=>{
    const bytes=readFileSync(join(base,name))
    assert.equal(sha(bytes),digest,name)
    return [name,bytes]
  })
}
const read=name=>readFileSync(join(root,name),'utf8')
if(mode==='stage'||mode==='released'){
  // Materialize a clean CRM from immutable Git blobs and exactly two pinned
  // overlay files. No services, generated outputs, settings or local logs.
  const overlay=verified(artifact)
  const rev=source.crm
  assert(!existsSync(root),'Use a new empty staging path')
  mkdirSync(root)
  const tar=execFileSync('git',['-c','core.autocrlf=false','archive','--format=tar',rev],{maxBuffer:256*1024*1024})
  execFileSync('tar',['-xf','-','-C',root],{input:tar})
  const middleware=read('src/middleware.ts')
  mkdirSync(join(root,'src/app/bridge'))
  for(const [name,bytes] of overlay)writeFileSync(join(root,name),bytes,{flag:'wx'})
  writeFileSync(join(root,'src/middleware.ts'),middleware.replace('const PUBLIC_PATHS = [',"const PUBLIC_PATHS = [\n  '/bridge',"))
  verifyCrm(root,source)
  console.log('Staged offline',rev,source.authority)
}else if(mode==='verify-candidate'){
  verifyCrm(root,source)
  const routes=JSON.parse(read('.next/server/app-paths-manifest.json'))
  for(const name of ['/bridge/route','/api/tenant-control/route','/api/tenant-bridge/route',
      '/api/auth/login/route','/api/internal/notifications/route','/settings/ai-connections/page',
      '/conference/demo/route','/login/page','/api/cases/[id]/payments/route']){
    assert(routes[name]&&existsSync(join(root,'.next/server',routes[name])),name)
  }
}else if(mode==='verify'){
  const routes=JSON.parse(read('.next/server/app-paths-manifest.json'))
  for(const path of ['/bridge/route','/api/auth/login/route','/api/internal/notifications/route','/conference/demo/route','/login/page']){
    assert(routes[path]&&existsSync(join(root,'.next/server',routes[path])),path)
  }
}else throw Error('Expected stage|released NEW_DIR VERIFIED_OVERLAY or verify-candidate BUILT_DIR or verify BUILT_101_DIR')
verified(root)
assert.match(read('src/middleware.ts'),/const PUBLIC_PATHS = \[\s*'\/bridge',/)
assert.deepEqual(JSON.parse(read('vercel.json')).regions,['dub1'])
console.log('CRM_PILOT_OVERLAY_PASS',mode)

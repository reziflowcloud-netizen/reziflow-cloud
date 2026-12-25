/** Offline packaging only. Never copy a deployment environment or modify a checkout. */
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const [mode,dir,artifact]=process.argv.slice(2)
const root=resolve(dir)
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const files={
  'src/app/bridge/route.js':'8041cd0ac7f752331183104c76fec4be58442638cde03df5b804fa0f1997e5a2',
  'src/lib/consent97.mjs':'3eb2d8cf23d8e1cf86b673f3c56cb88497fb88f8fd841f1d3509535fd060b113'
}
function verified(base){
  return Object.entries(files).map(([name,digest])=>{
    const bytes=readFileSync(join(base,name))
    assert.equal(sha(bytes),digest,name)
    return [name,bytes]
  })
}
const read=name=>readFileSync(join(root,name),'utf8')
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
if(mode==='stage'){
  const overlay=verified(artifact)
  const rev=git('rev-parse','HEAD')
  assert(!existsSync(root),'Use a new empty staging path')
  mkdirSync(root)
  const tar=execFileSync('git',['archive','--format=tar',rev],{maxBuffer:256*1024*1024})
  execFileSync('tar',['-xf','-','-C',root],{input:tar})
  const middleware=read('src/middleware.ts')
  const original=git('show','672f3cb2301c27ab1a4963cf912dd6378a14a4a0:src/middleware.ts')
  const billing=original.replace("  '/api/webhooks/meta/lead-ads',","  '/api/webhooks/meta/lead-ads',\n  '/api/webhooks/stripe-lifecycle',")
  const actual=middleware.replaceAll('\r\n','\n').trim()
  assert(actual===original||actual===billing,'Review changed middleware')
  for(const name of ['src/lib/authToken.ts','src/lib/sharedDemo.ts','src/lib/conferenceDemo.ts','src/app/api/auth/login/route.ts','src/app/login/page.tsx','src/app/api/internal/notifications/route.ts','next.config.js','certs/supabase-prod-ca-2021.pem']){
    assert.equal(git('rev-parse',rev+':'+name),git('rev-parse','672f3cb2301c27ab1a4963cf912dd6378a14a4a0:'+name),name)
  }
  mkdirSync(join(root,'src/app/bridge'))
  for(const [name,bytes] of overlay)writeFileSync(join(root,name),bytes,{flag:'wx'})
  writeFileSync(join(root,'src/middleware.ts'),middleware.replace('const PUBLIC_PATHS = [',"const PUBLIC_PATHS = [\n  '/bridge',"))
  console.log('Staged offline',rev)
}else if(mode==='verify'){
  const routes=JSON.parse(read('.next/server/app-paths-manifest.json'))
  for(const path of ['/bridge/route','/api/auth/login/route','/api/internal/notifications/route','/conference/demo/route','/login/page']){
    assert(routes[path]&&existsSync(join(root,'.next/server',routes[path])),path)
  }
}else throw Error('Expected stage NEW_DIR PREVIOUS_CRM_SOURCE or verify BUILT_DIR')
verified(root)
assert.match(read('src/middleware.ts'),/const PUBLIC_PATHS = \[\s*'\/bridge',/)
assert.deepEqual(JSON.parse(read('vercel.json')).regions,['dub1'])
console.log('CRM_PILOT_OVERLAY_PASS',mode)

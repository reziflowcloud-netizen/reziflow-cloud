// Distinct #102 + #98 release gate. The historical #101 pins remain independent.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,readdirSync,realpathSync,lstatSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {pins,verifyStage} from './verify.mjs'

const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
export const released='698d128d991a9fcf5ccb2891851d8135a39debff'
const main='672f3cb2301c27ab1a4963cf912dd6378a14a4a0'
const demo='src/app/conference/demo/route.ts'

export function candidateSource(useRelease=false){
  const crm=useRelease?released:git('rev-parse','HEAD')
  const authority='6b5734235d13574a1976427d36d27ea234b83cea'
  assert.equal(git('merge-base',main,released),main)
  assert.equal(git('merge-base',released,crm),released)
  // Compare to the live #102 source, not a mutable PR tip or the #101 rollback.
  const delta=git('diff','--name-only',released,crm,'--','src','public','certs','prisma',
    'package*.json','*.config.*','tsconfig.json','vercel.json')
  const reviewed = {
    [demo]:'40a421ac73230f4b2775dd4d0a3cdbc9a56b18c7',
    'src/lib/conferenceDemo.ts':'e06bd5b84b1153946e252bfe95d1a333f5ba3ebb',
    'src/lib/conferenceI18n.ts':'d16d146567c7795a8ef47057378c9ef8927587ec',
    'src/middleware.ts':'cb8ee1e6c782ad6212540818454597b64506c641',
  }
  if(delta){
    assert.deepEqual(delta.split(/\r?\n/),Object.keys(reviewed),'Review new CRM inputs')
    for(const [path,id] of Object.entries(reviewed))assert.equal(git('rev-parse',crm+':'+path),id,path)
  }
  assert.equal(git('rev-parse',authority+'^{commit}'),authority)
  // Preserve fast list/PATCH paths, filters, demo login, notifications, schema and TLS.
  assert.equal(git('diff','--name-only',pins.crm,released,'--',
    ':(literal)src/app/api/cases/[id]/route.ts','src/app/api/cases/route.ts',
    'src/app/api/clients/route.ts','src/app/api/leads/route.ts','src/app/cases/page.tsx',
    'src/app/clients/page.tsx','src/app/api/auth','src/app/login','src/app/conference',
    'src/lib/authToken.ts','src/lib/sharedDemo.ts','src/lib/conferenceDemo.ts',
    'src/app/api/internal/notifications','src/app/api/notifications','public','prisma',
    'certs','package*.json','next.config.js'),'','Unexpected change from #97')
  return {crm,authority,mcp:authority,
    middleware:delta?'f55abe98946d7a74726bbc8cfa3cf526e1c743318b7e25c43f3e00cb2ae7af03':pins.middleware,
    adapter:'e13f298a521a36045ec32b8c9682feb08be16ad2a307248981b807b18ac7ab83',
    authorityJS:'95c0af68350fde764f30eb4916146f6a54e25bd40c1a0a9e3061f49941b33c3d',
    mcpJS:'558736987ab3a44a256314ef464bac1f070595fd8b4d1f631168381961f539ab',
    mcpSynthetic:'48b2563bac13a6d23b16218ae6a6a341c54817b5a8a9f0c959ca2d3a361ec3fc'}
}

function verifyBuild(root){
  const next=join(root,'crm','.next'), standalone=join(next,'standalone')
  const routes=JSON.parse(readFileSync(join(next,'server/app-paths-manifest.json'),'utf8'))
  for(const name of ['/bridge/route','/api/auth/login/route','/api/internal/notifications/route',
    '/conference/demo/route','/login/page','/settings/ai-connections/page',
    '/api/cases/[id]/payments/route','/api/cases/[id]/payments/[paymentId]/route']){
    assert(routes[name],name)
    assert(lstatSync(join(standalone,'.next/server',routes[name])).isFile(),name)
  }
  assert(lstatSync(join(standalone,'server.js')).isFile())
  const files=readFileSync(new URL('./standalone-files.txt',import.meta.url),'utf8').trim().split(/\r?\n/)
  assert.equal(new Set(files).size,27)
  for(const file of files){
    const rel=join('node_modules',file)
    const actual=join(standalone,rel)
    assert.equal(realpathSync(actual),actual,file)
    assert(readFileSync(join(root,'crm',rel)).equals(readFileSync(actual)),file)
  }
  let statusFound=false
  const chunks=join(next,'static/chunks')
  for(const file of readdirSync(chunks,{recursive:true}).filter(p=>p.endsWith('.js'))){
    const text=readFileSync(join(chunks,file),'utf8')
    assert(!/BRIDGE_CONFIG|BEGIN (?:RSA |EC )?PRIVATE KEY|MCP_SERVING_CONFIG|AUTHORITY_DATABASE_URL|JWT_SECRET/.test(text),file)
    if(text.includes('/bridge?status=1')){
      statusFound=true
      assert(!/authorityOrigin|currentManagement|@[a-z0-9-]+\.(?:com|pl|net)\b/i.test(text),file)
    }
  }
  assert(statusFound,'Missing status UI')
  console.log('CANDIDATE_STANDALONE_27_ROUTES_CLIENT_PASS')
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const root=resolve(process.argv[2])
  assert(['exact','isolated'].includes(process.argv[3]))
  assert(process.argv.length===4||(process.argv.length===5&&process.argv[4]==='--released'))
  const source=candidateSource(process.argv[4]==='--released')
  verifyStage(root,process.argv[3]==='exact',source)
  verifyBuild(root)
  execFileSync(process.execPath,['tests/framework-artifacts.mjs'],{cwd:join(root,'crm'),stdio:'inherit'})
  console.log('CANDIDATE_COMBINED_PASS',source.crm,source.authority,process.argv[3])
}

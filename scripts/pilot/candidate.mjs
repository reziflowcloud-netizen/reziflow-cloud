// Distinct #102 + #98 release gate. The historical #101 pins remain independent.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,readdirSync,realpathSync,lstatSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {pins,verifyStage} from './verify.mjs'

const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const historical='698d128d991a9fcf5ccb2891851d8135a39debff'
export const released='54cf63aaf02d4a2823c9e89dbc6282b1a8ef37d3'
const main='672f3cb2301c27ab1a4963cf912dd6378a14a4a0'

export function candidateSource(useRelease=false){
  const crm=useRelease?released:git('rev-parse','HEAD')
  const authority='6b5734235d13574a1976427d36d27ea234b83cea'
  assert.equal(git('merge-base',main,released),main)
  assert.equal(git('merge-base',released,crm),released)
  // Compare to the live #102 source, not a mutable PR tip or the #101 rollback.
  const delta=git('diff','--name-only',released,crm,'--','src','public','certs','prisma',
    'package*.json','*.config.*','tsconfig.json','vercel.json')
  const reviewed = {
    'src/app/api/tenant-bridge/route.ts':'cfbe022abdbab636a7845dd43d01e7bfb9b6a0e4',
    'src/app/api/tenant-control/route.ts':'c386737949e398ba423cfc1a458146553acc6587',
    'src/app/settings/ai-connections/TenantConnections.tsx':'0f7b0053ccc89a0aae1df95f9a6a44afc0894374',
    'src/app/settings/ai-connections/page.tsx':'6dc1a574a4afe7756f8d8bda3f2fe420cadc2fc5',
    'src/app/settings/page.tsx':'89bb8336dfacb0f100284f394d6cf26dc59ce5b4',
    'src/lib/mcp/tenantBridge.mjs':'04154435ef5f4680ffb8b075089bd0f3a71d4676',
    'src/lib/mcp/tenantSettings.ts':'f3558b4604136341b0067ecf7dcf1ef1f921557a',
    'src/middleware.ts':'54279bb0969718aa496beb97716da6d88f97e98e',
    'vercel.json':'c28fc33a0a997b74aea7d7c3b0210f4bcbc5cdde',
  }
  if(delta){
    assert.deepEqual(delta.split(/\r?\n/),Object.keys(reviewed),'Review new CRM inputs')
    for(const [path,id] of Object.entries(reviewed))assert.equal(git('rev-parse',crm+':'+path),id,path)
  }
  assert.equal(git('rev-parse',authority+'^{commit}'),authority)
  // Preserve fast list/PATCH paths, filters, demo login, notifications, schema and TLS.
  assert.equal(git('diff','--name-only',pins.crm,historical,'--',
    ':(literal)src/app/api/cases/[id]/route.ts','src/app/api/cases/route.ts',
    'src/app/api/clients/route.ts','src/app/api/leads/route.ts','src/app/cases/page.tsx',
    'src/app/clients/page.tsx','src/app/api/auth','src/app/login','src/app/conference',
    'src/lib/authToken.ts','src/lib/sharedDemo.ts','src/lib/conferenceDemo.ts',
    'src/app/api/internal/notifications','src/app/api/notifications','public','prisma',
    'certs','package*.json','next.config.js'),'','Unexpected change from #97')
  return {crm,authority,mcp:authority,
    middleware:delta?'e6a1131913ee0286a3237ddca21b7e1a5d32c8cda907478e4d21789e9d800609':'eda116af1fd44c2cc29133bd44f4cfa7e567e6bb9de6822d5ba3ea0e1fb5b6a2',
    adapter:'e13f298a521a36045ec32b8c9682feb08be16ad2a307248981b807b18ac7ab83',
    authorityJS:'95c0af68350fde764f30eb4916146f6a54e25bd40c1a0a9e3061f49941b33c3d',
    mcpJS:'558736987ab3a44a256314ef464bac1f070595fd8b4d1f631168381961f539ab',
    mcpSynthetic:'48b2563bac13a6d23b16218ae6a6a341c54817b5a8a9f0c959ca2d3a361ec3fc'}
}

function verifyBuild(root,source){
  const next=join(root,'crm','.next'), standalone=join(next,'standalone')
  const routes=JSON.parse(readFileSync(join(next,'server/app-paths-manifest.json'),'utf8'))
  const extra=source.crm===released?[]:['/api/tenant-control/route','/api/tenant-bridge/route']
  for(const name of [...extra,'/bridge/route','/api/auth/login/route','/api/internal/notifications/route',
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
  verifyBuild(root,source)
  execFileSync(process.execPath,['tests/framework-artifacts.mjs'],{cwd:join(root,'crm'),stdio:'inherit'})
  console.log('CANDIDATE_COMBINED_PASS',source.crm,source.authority,process.argv[3])
}

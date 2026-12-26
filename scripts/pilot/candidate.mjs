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
    'src/app/calendar/layout.tsx':'2778ea34c00c0c9478e6ded401d70c283deab62d',
    'src/app/cases/layout.tsx':'91660e459f1b5b9594f1d5466500386bf9040c55',
    'src/app/clients/layout.tsx':'534cc10276bb602fd4eb70def0f78ed7c9a20a90',
    [demo]:'40a421ac73230f4b2775dd4d0a3cdbc9a56b18c7',
    'src/app/dashboard/layout.tsx':'51480fa840a5f0764ab0e6df20b5d816c25dbab3',
    'src/app/leads/layout.tsx':'5c4cb69fec44539fa6103bc71e399e54d6549e65',
    'src/app/settings/SettingsClient.tsx':'aa6b49769a88b6bc2ed74f45b4c9bdb936f1acce',
    'src/app/settings/layout.tsx':'0274f17d13b3fab7f5d541e5c14e8edc0fb76ea3',
    'src/app/stages/layout.tsx':'e4a86bdb20e7e51eeab0592dbd5d3c81bfb7d3e5',
    'src/app/tasks/layout.tsx':'aa0a809703f9d364be3b68edeba697bf75dbdcfd',
    'src/components/AuthenticatedUIProvider.tsx':'ef237298a0136ff0367b68e31e665ed46f722f79',
    'src/components/ConferenceDemoBar.module.css':'eb32ee19625e06a89dd668a855c82d1f9977f078',
    'src/components/ConferenceDemoBar.tsx':'695e879a624eeb2d5c78be947fe5070996dcbdb8',
    'src/components/layout/MoreBottomSheet.tsx':'bde7432fec258e7ba15bbb7c2065c77c2092993b',
    'src/components/layout/Sidebar.tsx':'c0244d4f44cf23157dc3d20506b3d044e0b708d6',
    'src/context/DemoNavigation.tsx':'47096084ad28e98568df39e0d092c435e4e705b8',
    'src/lib/conferenceDemo.ts':'88a69450de75021a14ec5dac000fe100e0ef1a04',
    'src/lib/conferenceI18n.ts':'d5eaf50907107de6fd315bff188b6a969f9200e3',
    'src/middleware.ts':'fa1559f894219db4257918d50d20a8afa4fabe7f',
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
    middleware:delta?'eda116af1fd44c2cc29133bd44f4cfa7e567e6bb9de6822d5ba3ea0e1fb5b6a2':pins.middleware,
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

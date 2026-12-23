// Offline byte-equivalence receipt. Does not read environment files or connect.
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {createHash,X509Certificate} from 'node:crypto'
import {resolve,dirname,sep} from 'node:path'
const base='e1d5406fa388dfe35dba02bdfa94ad2962baa7b9'
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
const allowed=new Set(['src/lib/c1RehearsalPolicy.ts','src/lib/c1Rehearsal.ts',
 'src/lib/prisma.ts','src/middleware.ts','src/app/api/auth/login/route.ts','vercel.json',
 'scripts/security/c1-next-source-equivalence.mjs','tests/security/c1-next-rehearsal.test.mjs',
 'docs/issue57-next-rehearsal-adapter-20261223.md','.github/workflows/c1-next-rehearsal.yml',
 '.github/workflows/framework-readiness.yml',
 '.github/workflows/meta-lead-ads-release-candidate.yml'])
const changed=git('diff','--name-only',base,'--').split('\n').filter(Boolean)
const untracked=git('ls-files','--others','--exclude-standard').split('\n').filter(Boolean)
const paths=[...new Set([...changed,...untracked])].sort()
if(paths.some(p=>!allowed.has(p)))throw Error('C1_UNREVIEWED_SOURCE_DELTA')
const checks=['package.json','package-lock.json','next.config.js','prisma/schema.prisma','certs/supabase-prod-ca-2021.pem']
const equivalence=checks.map(path=>{
 const original=execFileSync('git',['show',`${base}:${path}`],{stdio:['ignore','pipe','pipe']})
 const bytes=readFileSync(path)
 const canonical=git('hash-object','--path',path,path)
 if(canonical!==git('rev-parse',`${base}:${path}`))throw Error('C1_BASE_INPUT_CHANGED')
 // Windows checkout CRLF is distinguished from canonical Git source bytes.
 // Hosted Linux source/build receipts must report actual baseBytesEqual=true.
 if(path.startsWith('certs/')&&new X509Certificate(original).fingerprint256!==new X509Certificate(bytes).fingerprint256)throw Error('C1_CA_CERT_CHANGED')
 return {path,sha256:createHash('sha256').update(bytes).digest('hex'),
  canonicalGitBlobEqual:true,baseBytesEqual:original.equals(bytes)}
})
const deltas=paths.map(path=>({path,sha256:createHash('sha256').update(readFileSync(path)).digest('hex')}))
const config=JSON.parse(readFileSync('vercel.json','utf8'))
if(config.git?.deploymentEnabled?.['codex/issue57-next-rehearsal-20261223']!==false||
 JSON.stringify(config.regions)!==JSON.stringify(['dub1']))throw Error('C1_DEPLOYMENT_SCOPE_REFUSED')
let build=null
if(process.argv.includes('--build')){
 if(process.platform==='linux'&&equivalence.some(x=>!x.baseBytesEqual))throw Error('C1_LINUX_BASE_BYTES_DIFFER')
 const tracePath=resolve('.next/server/app/api/auth/login/route.js.nft.json')
 const trace=JSON.parse(readFileSync(tracePath,'utf8'))
 const ca=trace.files.filter(p=>p.endsWith('/certs/supabase-prod-ca-2021.pem'))
 if(ca.length!==1||createHash('sha256').update(readFileSync(resolve(dirname(tracePath),ca[0]))).digest('hex')!==equivalence.find(x=>x.path==='certs/supabase-prod-ca-2021.pem').sha256)
  throw Error('C1_ACTUAL_LOGIN_CA_TRACE_REFUSED')
 const paths=[resolve('.next/server/app/api/auth/login/route.js'),...trace.files.filter(p=>p.endsWith('.js')).map(p=>resolve(dirname(tracePath),p)).filter(p=>p.startsWith(resolve('.next')+sep))]
 if(!paths.some(path=>readFileSync(path,'utf8').includes('C1_NEXT_APP_RECEIPT')))throw Error('C1_LOGIN_OBSERVER_NOT_BUNDLED')
 build={loginTraceCaMatches:true,actualAppObserverBundled:true,databaseConnected:false}
}
console.log(JSON.stringify({event:'C1_NEXT_SOURCE_EQUIVALENCE',base,head:git('rev-parse','HEAD'),
 branch:git('branch','--show-current'),trackedDeltaCount:changed.length,untrackedDeltaCount:untracked.length,
 equivalence,deltas,build,configurationInstalled:false,productionAttested:false,databaseConnected:false}))

// Temporary Git transport only, never merge this branch into main.
// Copies only reviewed standalone Build Output; no deploy, deletes or moves.
import {readFile,mkdir,lstat,realpath,copyFile,readdir} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {buildHostedTlsCanary,allowedCanaryFile} from './build-hosted-tls-canary.mjs'
const fail=()=>{throw Error('HOSTED_CANARY_GIT_BUILD_REFUSED')}
const hash=b=>createHash('sha256').update(b).digest('hex')
const config={version:3,routes:[{src:'^/tls-readiness$',dest:'/tls-readiness'},{src:'^/.*$',status:404}]}
export async function stageHostedTlsCanary(){
  const root=await realpath(process.cwd())
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()
  const revision=git('rev-parse','HEAD')
  // These are public provider metadata only. Never read credentials/config here.
  if(process.env.VERCEL_ENV && process.env.VERCEL_ENV!=='preview')fail()
  if(process.env.VERCEL_GIT_COMMIT_SHA && process.env.VERCEL_GIT_COMMIT_SHA!==revision)fail()
  const changed=git('diff','HEAD','--','vercel.json','scripts/security/stage-hosted-tls-canary.mjs')
  if(changed || !git('ls-files','--','scripts/security/stage-hosted-tls-canary.mjs'))fail()
  const vc=JSON.parse(await readFile(path.join(root,'vercel.json')))
  if(vc.framework!==null || vc.git?.deploymentEnabled?.['codex/issue57-tls-canary-20261222']!==false || vc.regions?.join(',')!=='dub1')fail()
  // Byte-equivalent public security inputs compared with the reviewed H1 base.
  const base='c3fb9d847666be6a1ba7867f99b8c0aad5f6718d'
  for(const file of ['scripts/security/hosted-tls-readiness.mjs','tests/fixtures/hosted-tls-readiness-adapter.cjs','certs/supabase-prod-ca-2021.pem']){
    // git object comparison avoids checkout newline conversion differences.
    if(git('rev-parse',revision+':'+file)!==git('rev-parse',base+':'+file))fail()
  }
  const vercel=path.join(root,'.vercel'),destination=path.join(vercel,'output')
  await mkdir(vercel,{recursive:true});if(await realpath(vercel)!==vercel)fail()
  try{await lstat(destination);fail()}catch(e){if(e.code!=='ENOENT')throw e}
  const name='hosted-tls-canary-git-'+revision.slice(0,16)
  const built=await buildHostedTlsCanary(name)
  if(built.sourceRevision!==revision)fail()
  const source=path.join(root,'work',name,'.vercel/output'),fn='functions/tls-readiness.func'
  const receipt=JSON.parse(await readFile(path.join(source,fn,'canary-source-receipt.json')))
  if(receipt.sourceRevision!==revision || hash(JSON.stringify({sourceRevision:revision,files:receipt.files}))!==receipt.sourceReceiptSHA256)fail()
  if(JSON.stringify(JSON.parse(await readFile(path.join(source,'config.json'))))!==JSON.stringify(config))fail()
  const expected=['config.json',fn+'/.vc-config.json',fn+'/canary-source-receipt.json',...Object.keys(receipt.files).map(f=>fn+'/'+f)].sort()
  const entries=await readdir(source,{recursive:true,withFileTypes:true})
  if(entries.some(e=>!e.isFile()&&!e.isDirectory()))fail()
  const actual=entries.filter(e=>e.isFile()).map(e=>path.relative(source,path.join(e.parentPath,e.name)).split(path.sep).join('/')).sort()
  if(JSON.stringify(actual)!==JSON.stringify(expected))fail()
  for(const file of expected){
    const full=path.join(source,file)
    if(await realpath(full)!==full || !(await lstat(full)).isFile())fail()
    if(file.startsWith(fn+'/') && receipt.files[file.slice(fn.length+1)]){
      const rel=file.slice(fn.length+1)
      if(!allowedCanaryFile(rel) || hash(await readFile(full))!==receipt.files[rel])fail()
    }
  }
  await mkdir(destination)
  for(const file of expected){const target=path.join(destination,file);await mkdir(path.dirname(target),{recursive:true});await copyFile(path.join(source,file),target,1)}
  return {event:'HOSTED_CANARY_GIT_BUILD_PASS',sourceRevision:revision,files:expected.length,linuxDeploymentReady:built.linuxDeploymentReady}
}
if(process.argv[1] && import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  try{console.log(JSON.stringify(await stageHostedTlsCanary()))}catch{console.error('HOSTED_CANARY_GIT_BUILD_REFUSED');process.exitCode=1}
}

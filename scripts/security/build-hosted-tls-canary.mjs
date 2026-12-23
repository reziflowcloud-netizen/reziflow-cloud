// Offline Build Output API packaging only. Does not read runtime environment,
// credentials, profiles, CRM data, or invoke deployment. Existing output refused.
import {readFile,writeFile,mkdir,lstat,realpath,copyFile} from 'node:fs/promises'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {createHash,X509Certificate} from 'node:crypto'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
const require=createRequire(import.meta.url)
const adapter='tests/fixtures/hosted-tls-readiness-adapter.cjs'
const factory='scripts/security/hosted-tls-readiness.mjs'
const ca='certs/supabase-prod-ca-2021.pem'
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const fail=()=>{throw Error('HOSTED_CANARY_PACKAGE_REFUSED')}
export function allowedCanaryFile(file){
  if(file.includes('\\') || file.split('/').some(v=>!v || v==='..') || /(?:^|\/)(?:\.env[^/]*|\.qa|work|private|maintenance)(?:\/|$)/i.test(file))return false
  return [adapter,factory,ca,'package.json'].includes(file) || (/^node_modules\/(?:@prisma\/(?:client|debug|engines|engines-version)|\.prisma\/client)\//.test(file) && /\.(?:[cm]?js|json|prisma|node|wasm)$/.test(file))
}
async function regular(root,file){
  const full=path.resolve(root,file)
  if(!full.startsWith(root+path.sep) || await realpath(full)!==full || !(await lstat(full)).isFile())fail()
  return full
}
export async function buildHostedTlsCanary(name){
  if(!/^hosted-tls-canary-[a-z0-9-]{1,60}$/.test(name??''))fail()
  const root=await realpath(process.cwd())
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()
  const sourceRevision=git('rev-parse','HEAD')
  if(!/^[a-f0-9]{40}$/.test(sourceRevision))fail()
  const publicSources=[adapter,factory,ca,'package.json','package-lock.json','scripts/security/build-hosted-tls-canary.mjs']
  for(const file of publicSources){await regular(root,file);if(git('diff','HEAD','--',file) || !git('ls-files','--',file))fail()}
  const lock=JSON.parse(await readFile(path.join(root,'package-lock.json'),'utf8'))
  if(lock.packages?.['node_modules/@prisma/client']?.version!=='5.22.0' || lock.packages?.['node_modules/prisma']?.version!=='5.22.0')fail()
  for(const pkg of ['node_modules/@prisma/client/package.json','node_modules/.prisma/client/package.json']){
    if(JSON.parse(await readFile(await regular(root,pkg),'utf8')).version!=='5.22.0')fail()
  }
  const bytes=await readFile(await regular(root,ca)),cert=new X509Certificate(bytes)
  if(!cert.ca || cert.fingerprint256!=='80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA' || bytes.includes('PRIVATE KEY'))fail()
  const {nodeFileTrace}=require('next/dist/compiled/@vercel/nft')
  const trace=await nodeFileTrace([adapter,factory],{base:root,processCwd:root,
    ignore:file=>/^(?:\.next|work|\.git|\.qa|private)(?:\/|\\|$)/.test(file)})
  if(trace.warnings.size)fail()
  const files=[...new Set([...trace.fileList].map(f=>f.split(path.sep).join('/')).concat([adapter,factory,ca]))].sort()
  for(const file of files){if(!allowedCanaryFile(file))fail();await regular(root,file)}
  if(!files.some(f=>/^node_modules\/\.prisma\/client\/.*\.node$/.test(f)))fail()
  const fileHashes={}
  for(const file of files)fileHashes[file]=hash(await readFile(path.resolve(root,file)))
  const receipt={kind:'inactive standalone TLS canary source receipt',sourceRevision,platform:process.platform,linuxDeploymentReady:process.platform==='linux',files:fileHashes,sourceReceiptSHA256:hash(JSON.stringify({sourceRevision,files:fileHashes})),networkAccess:false,credentialsIncluded:false}
  const work=path.join(root,'work')
  await mkdir(work,{recursive:true});if(await realpath(work)!==work || !(await lstat(work)).isDirectory())fail()
  const output=path.join(work,name)
  await mkdir(output) // exclusive; do not overwrite or delete any old package
  const out=path.join(output,'.vercel/output'),fn=path.join(out,'functions/tls-readiness.func')
  await mkdir(fn,{recursive:true})
  for(const file of files){const dest=path.join(fn,file);await mkdir(path.dirname(dest),{recursive:true});await copyFile(path.resolve(root,file),dest)}
  await writeFile(path.join(fn,'canary-source-receipt.json'),JSON.stringify(receipt,null,2),{flag:'wx'})
  await writeFile(path.join(fn,'.vc-config.json'),JSON.stringify({runtime:'nodejs24.x',handler:adapter,launcherType:'Nodejs',shouldAddHelpers:false,maxDuration:60,regions:['dub1']}),{flag:'wx'})
  await writeFile(path.join(out,'config.json'),JSON.stringify({version:3,routes:[{src:'^/tls-readiness$',dest:'/tls-readiness'},{src:'^/.*$',status:404}]}),{flag:'wx'})
  await writeFile(path.join(output,'build-receipt.json'),JSON.stringify(receipt,null,2),{flag:'wx'})
  return {event:'HOSTED_CANARY_PACKAGE_PASS',sourceRevision,files:files.length,linuxDeploymentReady:receipt.linuxDeploymentReady}
}
if(process.argv[1] && import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  try{console.log(JSON.stringify(await buildHostedTlsCanary(process.argv[2])))}catch{console.error('HOSTED_CANARY_PACKAGE_REFUSED');process.exitCode=1}
}

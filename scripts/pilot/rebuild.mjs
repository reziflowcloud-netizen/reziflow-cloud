// Reconstruct the approved baseline from immutable Git objects, never a deployment tree.
import {execFileSync} from 'node:child_process'
import {readFileSync, writeFileSync, mkdirSync, existsSync, realpathSync} from 'node:fs'
import {generateKeyPairSync} from 'node:crypto'
import {join, resolve, sep} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {pins, check, verifyStage} from './verify.mjs'

const released=process.argv.at(-1)==='--released'
const candidate=released||process.argv.at(-1)==='--candidate'
if(candidate)process.argv.pop()
const [dir,reference,...extra]=process.argv.slice(2)
assert(dir&&!extra.length&&process.versions.node==='24.14.0'&&!process.env.VERCEL)
const root=resolve(dir)
assert(!existsSync(root)&&!realpathSync(resolve(root,'..')).startsWith(realpathSync('.')+sep)
  &&realpathSync(resolve(root,'..'))!==realpathSync('.'),'use a fresh directory outside this checkout')
const git=(...args)=>execFileSync('git',['-c','core.autocrlf=false',...args],{maxBuffer:256*1024*1024})
const from=(sha,target,...paths)=>{
  const input=git('archive','--format=tar',sha,...paths)
  execFileSync('tar',['-xf','-','-C',target],{input})
}
const services=join(root,'services'),crm=join(root,'crm')
const source=candidate?(await import('./candidate.mjs')).candidateSource(released):pins
function roots(){
  if(!reference){
    const key=()=>generateKeyPairSync('ed25519').publicKey.export({format:'pem',type:'spki'})
    return {release:key(),custody:key()}
  }
  // An optional *public code* reference only. Never import or execute the artifact.
  const js=readFileSync(reference,'utf8')
  check(js,source.mcpJS)
  const [,release,custody]=js.match(/define_PILOT_ANCHORS_default = \{ release: ("[^"]+"), custody: ("[^"]+") \};/)
  return {release:JSON.parse(release),custody:JSON.parse(custody)}
}
const keys=JSON.stringify(roots())
const changed=git('diff','--name-only',pins.authority,pins.mcp,'--','src','serving','current','prisma','package*.json').toString().trim()
assert.equal(changed,'src/lib/mcp/server.mjs','review the whole service delta')
mkdirSync(root)
mkdirSync(services)
mkdirSync(crm)
from(source.crm,crm)
from(source.authority,services,'serving','current','src','prisma','package.json','package-lock.json')
const env={...process.env,NEXT_TELEMETRY_DISABLED:'1',PRISMA_HIDE_UPDATE_MESSAGE:'1'}
for(const name of Object.keys(env))if(/(?:DATABASE_URL|PRIVATE_STORE|DIRECT_URL|MCP_|BRIDGE_|AUTHORITY_|^PG|JWT_SECRET|DEMO_BINDING)/i.test(name))delete env[name]
function run(command,args,cwd=services,input){
  execFileSync(command,args,{cwd,env,input,stdio:['pipe','inherit','inherit']})
}
const node=(args,...rest)=>run(process.execPath,args,...rest)
const install=cwd=>{
  const args=['ci','--ignore-scripts','--no-audit','--no-fund']
  if(process.platform==='win32')node([join(process.execPath,'..','node_modules/npm/bin/npm-cli.js'),...args],cwd)
  else run('npm',args,cwd)
}
console.log('Installing locked service dependencies')
install(services)
install(join(services,'serving'))
for(const schema of ['prisma/schema.prisma','serving/private.prisma']){
  const path=join(services,schema)
  const source=readFileSync(path,'utf8')
  const target=source.replace('provider = "prisma-client-js"','provider = "prisma-client-js"\n  binaryTargets = ["native", "rhel-openssl-3.0.x"]')
  assert.notEqual(source,target)
  writeFileSync(path,target)
  node(['node_modules/prisma/build/index.js','generate','--schema',schema])
}
const {build}=await import(pathToFileURL(join(services,'serving/node_modules/esbuild/lib/main.js')))
const bundle=await build({absWorkingDir:services,entryPoints:['serving/crm.mjs'],bundle:true,
  format:'esm',target:'node24',platform:'node',external:['jose'],write:false})
// esbuild annotated zod paths using the original machine's dependency junction.
// Reproduce only these comments. The final bytes must match the shipped file.
const adapter=bundle.outputFiles[0].text.replace(/^\/\/ node_modules\/zod\//gm,'// ../LegalHub-8047800755-edc4de08/node_modules/zod/')
check(adapter,source.adapter)
mkdirSync(join(crm,'src/app/bridge'))
// The approved adapter had LF between lines and one final CRLF.
const route=readFileSync(new URL('./route.js',import.meta.url),'utf8').replaceAll('\r\n','\n').replace(/\n$/,'\r\n')
writeFileSync(join(crm,'src/app/bridge/route.js'),route,{flag:'wx'})
writeFileSync(join(crm,'src/lib/consent97.mjs'),adapter,{flag:'wx'})
const middleware=join(crm,'src/middleware.ts')
writeFileSync(middleware,readFileSync(middleware,'utf8').replace('const PUBLIC_PATHS = [',"const PUBLIC_PATHS = [\n  '/bridge',"))
const ca=join(crm,'certs/supabase-prod-ca-2021.pem')
check(readFileSync(ca),pins.ca)
const {pack}=await import(pathToFileURL(join(services,'serving/pack-split.mjs')))
for(const side of ['authority','mcp']){
  if(side==='mcp'&&!candidate)from(pins.mcp,services,changed)
  node(['serving/build.mjs','--release-roots'],services,keys)
  const dst=join(root,side)
  mkdirSync(dst)
  const old=process.cwd()
  process.chdir(services)
  try{pack(dst,'serving/out',side,ca)}finally{process.chdir(old)}
}
verifyStage(root,Boolean(reference),source)
install(crm)
node(['scripts/check-pilot-adapter.mjs',crm],process.cwd())
if(candidate)node(['scripts/pilot/check-status.mjs',crm],process.cwd())
if(!reference){
  writeFileSync(join(root,'isolated-fixture'),'synthetic',{flag:'wx'})
  console.log('ISOLATED_PUBLIC_KEYS_ONLY_NOT_RELEASE_ELIGIBLE')
}

import {build} from 'esbuild'
import {readFileSync,writeFileSync,cpSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {releaseAnchors} from './release-anchors.mjs'
const test=process.argv.includes('--isolated-review')
if(test&&(process.env.GITHUB_ACTIONS!=='true'||process.env.VERCEL))throw Error('test build refused')
// Public keys are supplied by the reviewed offline build, never by the running handler.
const approved=process.argv.includes('--release-roots')
if(approved&&(test||process.env.VERCEL))throw Error('offline release build only')
const roots=approved?JSON.parse(readFileSync(0,'utf8')):test?JSON.parse(readFileSync(process.env.CONTROL_ROOT+'/public.json','utf8')):releaseAnchors
if(approved){
  const {createPublicKey}=await import('node:crypto')
  if(Object.keys(roots).sort().join(',')!=='custody,release')throw Error('root list')
  const keys=Object.values(roots).map(pem=>{
    if(typeof pem!=='string'||!/^-----BEGIN PUBLIC KEY-----\n[A-Za-z0-9+/=]+\n-----END PUBLIC KEY-----\n?$/.test(pem))throw Error('public key required')
    const key=createPublicKey(pem)
    if(key.asymmetricKeyType!=='ed25519')throw Error('root type')
    return key
  })
  if(keys[0].equals(keys[1]))throw Error('distinct roots required')
}
for(const revision of ['crm','authority','mcp','replacement']){
  const side=revision==='replacement'?'mcp':revision
  const dir='serving/out/'+revision
  const outfile=dir+'/index.mjs'
  const result=await build({define:{__PILOT_ANCHORS__:JSON.stringify(roots),__PILOT_TEST__:String(test)},entryPoints:['serving/'+side+'.mjs'],outfile,platform:'node',target:'node24',
    banner:{js:'export const revision='+JSON.stringify(revision)},format:'esm',bundle:true,packages:'external',metafile:true,
    external:['./generated-private/index.js'],plugins:side!=='mcp'?[]:[{
      name:'private-only',setup(b){
        b.onResolve({filter:/^@prisma\/client$/},()=>({path:'./generated-private/index.js',external:true}))
        b.onResolve({filter:/\/(authToken|hostedProfileSession|crmPilotProfiles)\.ts$/},()=>({path:'no-login',namespace:'private'}))
        b.onLoad({filter:/.*/,namespace:'private'},()=>({contents:
          "export function assertCrmPilotDbScope(){throw Error()} export function verifyToken(){throw Error()} export function tokenSessionVersion(){throw Error()} export function hostedProfileSessionCookieName(){throw Error()}"}))
      }
    }]})
  const bytes=readFileSync(outfile)
  if(side==='crm'&&/AUTHORITY_DATABASE_URL|@prisma\/client|generated-private/.test(bytes.toString()))throw Error('CRM boundary')
  if(side==='authority'&&/process\.env\.JWT_SECRET|generated-private|MCP_SERVING_CONFIG/.test(bytes.toString()))throw Error('authority boundary')
  if(side==='mcp'){
    if(/@prisma\/client|scripts\/security|tests\/|process\.env\.(JWT_SECRET|DATABASE_URL)|fixture_runtime/.test(bytes.toString()))throw Error('artifact boundary')
    cpSync('serving/generated-private',dir+'/generated-private',{recursive:true})
  }
  const deps=JSON.parse(readFileSync('package.json')).dependencies
  const names=result.metafile.outputs[outfile].imports.filter(i=>!i.path.startsWith('.')&&!i.path.startsWith('node:')).map(i=>i.path)
  const dependencies=Object.fromEntries(names.map(name=>{
    if(!deps[name])throw Error(name)
    return [name,JSON.parse(readFileSync('node_modules/'+name+'/package.json')).version]
  }))
  writeFileSync(dir+'/package.json',JSON.stringify({private:true,type:'module',engines:{node:'24.x'},dependencies},null,2))
  console.log(revision,createHash('sha256').update(bytes).digest('hex'),Object.keys(dependencies))
}

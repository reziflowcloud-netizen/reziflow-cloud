import {build} from 'esbuild'
import {readFileSync,writeFileSync,cpSync} from 'node:fs'
import {createHash} from 'node:crypto'
for(const revision of ['crm','mcp','replacement']){
  const side=revision==='crm'?'crm':'mcp'
  const dir='serving/out/'+revision
  const outfile=dir+'/index.mjs'
  const result=await build({entryPoints:['serving/'+side+'.mjs'],outfile,platform:'node',target:'node24',
    banner:{js:'export const revision='+JSON.stringify(revision)},format:'esm',bundle:true,packages:'external',metafile:true,
    external:['./generated-private/index.js'],plugins:side==='crm'?[]:[{
      name:'private-only',setup(b){
        b.onResolve({filter:/^@prisma\/client$/},()=>({path:'./generated-private/index.js',external:true}))
        b.onResolve({filter:/\/(authToken|hostedProfileSession|crmPilotProfiles)\.ts$/},()=>({path:'no-login',namespace:'private'}))
        b.onLoad({filter:/.*/,namespace:'private'},()=>({contents:
          "export function assertCrmPilotDbScope(){throw Error()} export function verifyToken(){throw Error()} export function tokenSessionVersion(){throw Error()} export function hostedProfileSessionCookieName(){throw Error()}"}))
      }
    }]})
  const bytes=readFileSync(outfile)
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

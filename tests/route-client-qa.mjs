import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { resolve,dirname,posix } from 'node:path'
import { NextRequest } from 'next/server.js'
import ts from 'typescript'

const require=createRequire(import.meta.url),root=resolve(import.meta.dirname,'..')
// Actual route handlers/services and PostgreSQL. Only authenticated request
// context and external push delivery are replaced in this isolated harness.
export function routeClient(db,actor,mocks={}){
  const cache=new Map()
  function load(path){
    const key=posix.normalize(path).replace(/\.ts$/,'')
    if(mocks[key])return mocks[key]
    if(key==='src/lib/prisma')return {prisma:db}
    if(key==='src/lib/auth')return {getUser:async()=>actor,getOrganizationId:user=>user.organizationId}
    if(key==='src/lib/assignmentDelivery')return {dispatchAssignmentPush:async()=>{}}
    if(cache.has(key))return cache.get(key)
    const exports={};cache.set(key,exports)
    const {outputText}=ts.transpileModule(readFileSync(resolve(root,key+'.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}})
    new Function('require','exports',outputText)(id=>id.startsWith('@/')?load('src/'+id.slice(2)):id.startsWith('.')?load(posix.join(dirname(key).replaceAll('\\','/'),id)):require(id),exports)
    return exports
  }
  const send=async(path,{method='GET',body,params,headers={}}={})=>{
    const request=new NextRequest('http://127.0.0.1/api/'+path,{method,headers:{'Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})})
    const response=await load('src/app/api/'+path.split('?')[0]+'/route')[method](request,{params})
    return {status:response.status,body:await response.json()}
  }
  send.module=load
  return send
}

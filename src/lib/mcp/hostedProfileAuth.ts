import type {PrismaClient,Prisma} from '@prisma/client'
import {headers} from 'next/headers'
import {hostedProfileConfig} from './hostedProfile.mjs'
import {assertHostedProfileSession} from './hostedProfileAttestation'
import {namedCrmPilotActor,assertNamedCrmPilotAdmin,assertNamedCrmReadResult} from './crmPilotProfiles'
import {hostedProfileEdgeConfig,verifyHostedProfileNodeProof,hostedProfileRequestAllowed} from './hostedProfileIngress'
export const hostedPilotActor=namedCrmPilotActor

// A fresh internal middleware proof is required even if a framework route is
// invoked directly. The public forwarded headers are never sufficient here.
export async function hostedProfileAppIngress(request?:Request){
  if(!process.env.MCP_HOSTED_PROFILE_MODE)return true
  const config=hostedProfileConfig(),edge=await hostedProfileEdgeConfig()
  if(!config||!edge)return false
  const values=request?.headers??await headers(),method=values.get('x-legalhub-hosted-method')||'',path=values.get('x-legalhub-hosted-path')||''
  if(!hostedProfileRequestAllowed(new URL(path,edge.origin).pathname))return false
  if(request&&(method!==request.method||path!==new URL(request.url).pathname+new URL(request.url).search))return false
  if(!['GET','POST'].includes(method))return false
  return verifyHostedProfileNodeProof(edge,process.env,method,path,values.get('host')||'',values.get('x-legalhub-hosted-proof')||'',values.get('x-legalhub-hosted-stamp')||'')
}
export async function hostedProfileAuthRead<T>(db:PrismaClient,read:(client:Prisma.TransactionClient)=>Promise<T>):Promise<T>{
  const config=hostedProfileConfig()
  if(!config)return read(db)
  return db.$transaction(async tx=>{
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3000ms'")
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout='500ms'")
    await assertHostedProfileSession(tx,'auth',config)
    await assertNamedCrmPilotAdmin(tx,config)
    const value=await read(tx)
    assertNamedCrmReadResult(value,config)
    return value
  },{timeout:5000,maxWait:500})
}

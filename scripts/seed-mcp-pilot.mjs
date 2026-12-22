import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { randomBytes,randomUUID,generateKeyPairSync } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'
const db=new PrismaClient({datasourceUrl:'postgresql://synthetic@127.0.0.1:55470/analytics_qa'})
try{
  assert.equal(await db.organization.count({where:{id:{not:'org_default'}}}),0,'Fresh synthetic CRM required')
  for(const name of ['user','lead','client','case','task'])assert.equal(await db[name].count(),0,'Empty synthetic entity tables required')
  const password=randomBytes(18).toString('base64url'),actors=[]
  for(const [suffix,n] of [['a',10],['b',5]]){
    const organization=await db.organization.create({data:{name:'ARTIFICIAL LegalHub '+suffix.toUpperCase(),slug:'artificial-'+randomUUID()}})
    const user=await db.user.create({data:{organizationId:organization.id,name:'ARTIFICIAL Owner '+suffix,role:'owner',email:'synthetic-'+suffix+'@example.test',password:await bcrypt.hash(password,12)}})
    actors.push({id:user.id,organizationId:organization.id,sessionVersion:0,email:user.email})
    await db.lead.createMany({data:Array.from({length:n},()=>({organizationId:organization.id,createdAt:new Date('2026-11-10T12:00Z'),source:'manual',status:'Новый',fullName:'ARTIFICIAL PERSON'}))})
  }
  const key=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'});Object.assign(key,{kid:randomUUID(),use:'sig',alg:'RS256'})
  const config={provenance:'fresh-empty-cluster-20261215',crmUrl:'postgresql://synthetic@127.0.0.1:55470/analytics_qa',privateUrl:'postgresql://synthetic@127.0.0.1:55470/analytics_release_qa',actors,password,jwtSecret:randomBytes(48).toString('base64url'),privateKey:randomBytes(32).toString('base64'),proxySecret:randomBytes(32).toString('base64url'),cookieKeys:[randomBytes(48).toString('base64url')],jwks:{keys:[key]},clients:[
    {client_id:'legalhub-synthetic-chatgpt',redirect_uris:['https://chatgpt.com/connector_platform_oauth_redirect'],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'},
    {client_id:'legalhub-synthetic-claude',redirect_uris:['https://claude.ai/api/mcp/auth_callback'],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'},
    {client_id:'legalhub-synthetic-local',redirect_uris:['http://127.0.0.1:19091/callback'],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'},
  ]}
  // Loopback local test client is removed before exposing the HTTPS pilot.
  writeFileSync('.qa/synthetic-pilot.json',JSON.stringify(config,null,2),{flag:'wx',mode:0o600})
  writeFileSync('.qa/synthetic-control.json',JSON.stringify({ready:false,stop:false}),{flag:'wx'})
  console.log('Fresh artificial CRM accounts and isolated pilot keys created; no values logged')
}finally{await db.$disconnect()}

import assert from 'node:assert/strict'
import { mkdirSync,writeFileSync,existsSync } from 'node:fs'
import { randomBytes,randomUUID,generateKeyPairSync } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'
import { digest } from './control.mjs'

const dir='.qa/work-pilot-v2'
assert.equal(existsSync(dir),false,'A new pilot must never overwrite an old handoff')
const crmUrl='postgresql://synthetic@127.0.0.1:55471/analytics_qa',privateUrl='postgresql://synthetic@127.0.0.1:55471/analytics_release_qa'
const db=new PrismaClient({datasourceUrl:crmUrl}),ledger=new PrismaClient({datasourceUrl:privateUrl})
try{
  assert.equal(await db.organization.count({where:{id:{not:'org_default'}}}),0)
  for(const name of ['user','lead','client','case','task'])assert.equal(await db[name].count(),0)
  assert.equal((await ledger.$queryRaw`SELECT count(*)::int AS n FROM mcp_private."Journal"`)[0].n,0)
  const run=randomUUID().slice(0,8),actors=[]
  for(const [alias,n] of [['A',10],['B',5]]){
    const org=await db.organization.create({data:{name:'ARTIFICIAL WORK '+alias,slug:'work-'+run+'-'+alias.toLowerCase()}}),password=randomBytes(24).toString('base64url')
    const user=await db.user.create({data:{organizationId:org.id,name:'ARTIFICIAL WORK OWNER '+alias,email:'work-'+run+'-'+alias.toLowerCase()+'@example.test',password:await bcrypt.hash(password,12),role:'owner'}})
    actors.push({alias,id:user.id,organizationId:org.id,sessionVersion:0,email:user.email,password,expectedLeads:n})
    await db.lead.createMany({data:Array.from({length:n},()=>({organizationId:org.id,fullName:'ARTIFICIAL ONLY',status:'Новый',source:'manual',createdAt:new Date('2026-11-10T12:00Z')}))})
  }
  const key=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'});Object.assign(key,{kid:randomUUID(),use:'sig',alg:'RS256'})
  const activationCode=randomBytes(32).toString('base64url')
  const config={provenance:'fresh-work-pilot-v2-20261215',run,crmUrl,privateUrl,actors,activationHash:digest(activationCode),jwtSecret:randomBytes(48).toString('base64url'),privateKey:randomBytes(32).toString('base64'),proxySecret:randomBytes(32).toString('base64url'),cookieKeys:[randomBytes(48).toString('base64url')],jwks:{keys:[key]},clients:[
    {client_id:'legalhub-work-'+run+'-chatgpt',redirect_uris:['https://chatgpt.com/connector_platform_oauth_redirect'],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'},
    {client_id:'legalhub-work-'+run+'-claude',redirect_uris:['https://claude.ai/api/mcp/auth_callback'],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'}]}
  mkdirSync(dir,{recursive:false});writeFileSync(dir+'/config.json',JSON.stringify(config,null,2),{flag:'wx',mode:0o600});writeFileSync(dir+'/handoff-code.txt',activationCode,{flag:'wx',mode:0o600})
  console.log('FRESH_WORK_PILOT_PREPARED two artificial owners; journal empty; organizations default OFF; no credentials printed')
}finally{await db.$disconnect();await ledger.$disconnect()}

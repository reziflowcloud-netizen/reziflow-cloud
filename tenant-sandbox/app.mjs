// Separate loopback application. No dependency from the deployed pilot or CRM.
import express from 'express'
import { tools } from '../current/tools.mjs'
import { createReader } from '../current/reader.mjs'

import { randomBytes, randomUUID, generateKeyPairSync } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { createMcpApp } from '../src/lib/mcp/server.mjs'
import { verifyToken, tokenSessionVersion } from '../src/lib/authToken.ts'
import { withPilotEligibility } from '../src/lib/mcp/pilotEligibility.ts'
import { createAnalyticsService } from '../src/lib/analytics/service.ts'
import { PostgresAnalyticsReleaseStore } from '../src/lib/analytics/releaseStore.ts'
import { AnalyticsError } from '../src/lib/analytics/policy.ts'

const clients = new Map([['synthetic-chatgpt','ChatGPT'], ['synthetic-claude','Claude']])
const reject = () => { throw new AnalyticsError(403,'CONSENT_REQUIRED') }
const route = '/tenant-controls'
import { TenantStore } from '../serving/tenant-store.mjs'

export function targetUrls(){
  const crm=process.env.ANALYTICS_QA_URL, ledger=process.env.ANALYTICS_LEDGER_QA_URL
  const match=/^postgresql:\/\/synthetic:synthetic-ci-only@127\.0\.0\.1:([1-9]\d{3,4})\/analytics_qa$/.exec(crm)
  if(!match || +match[1]<1025 || +match[1]===5432 || +match[1]>65535 ||
     ledger!==crm.replace('/analytics_qa','/analytics_release_qa')) reject()
  return {crm:crm.replace('/analytics_qa','/current_fixture'),ledger}
}

export async function createTenantConsentApp({enabled=false,issuer,callback,pins,clock,key,handleCRM}={}){
  const app=express().disable('x-powered-by')
  if(!enabled) return {app:app.use((_req,res)=>res.sendStatus(404))}
  if(enabled!==true||process.env.VERCEL||process.env.NODE_ENV==='production'||process.env.MCP_HOSTED_PROFILE_MODE||
      !/^http:\/\/127\.0\.0\.1:[1-9]\d{3,4}$/.test(issuer)||
      !/^http:\/\/127\.0\.0\.1:[1-9]\d{3,4}\/callback$/.test(callback)||
      !Array.isArray(pins)||!pins.length||pins.length>20) reject()
  const allowed=new Map()
  for(const p of pins){
    if(!Number.isSafeInteger(p.id)||p.id<=0||typeof p.organizationId!=='string'||!p.organizationId||
       !/^qa-[a-f0-9-]{36}$/.test(p.reference)||allowed.has(p.organizationId)) reject()
    allowed.set(p.organizationId,{...p,consentActorId:p.id,consentReference:p.reference})
  }
  const urls=targetUrls()
  const db=new PrismaClient({datasourceUrl:urls.crm}), ledger=new PrismaClient({datasourceUrl:urls.ledger})
  const close=()=>Promise.all([db.$disconnect(),ledger.$disconnect()])
  const api=createAnalyticsService(db,new PostgresAnalyticsReleaseStore(ledger),clock)
  const check=p=>withPilotEligibility(p,allowed.get(p.organizationId),async()=>{
    const user=await db.user.findFirst({where:{id:p.id,organizationId:p.organizationId,role:'admin',restrictedAccess:false,
      sessionVersion:p.sessionVersion,organization:{status:'active',slug:{startsWith:'tenant-sandbox-'}}},
      select:{organization:{select:{name:true}}}})
    if(!user?.organization||!Number.isInteger(p.sessionVersion)) reject()
    return user.organization.name
  })
  const store=new TenantStore(ledger,key,allowed,check,clients)
  store.resource=issuer+'/mcp'
  const analytics={
    syntheticData:true,
    currentTools:{
      ...tools(createReader(db)),
      async audit(tx,connection,tool,outcome){
        if(!['crm_query','crm_records','crm_help'].includes(tool)||!['allowed','denied'].includes(outcome)) reject()
        const event=JSON.stringify({connection,tool,outcome,at:Date.now()})
        await tx.$executeRaw`INSERT INTO mcp_private."Artifact" (model,key,value,expires)
          VALUES ('CurrentJournalV1',${randomUUID()},${event},now()+interval '30 days')`
      }
    },
    async catalog(p){await check(p);return api.catalog(p)},
    async query(p,input){await check(p);return api.query(p,input)}
  }
  const signing=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'})
  const core=createMcpApp({enabled:true,issuer,syntheticHttp:true,analytics,store,
    clients:[...clients.keys()].map(client_id=>({client_id,redirect_uris:[callback],response_types:['code'],
      grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'})),
    cookieKeys:[randomBytes(48).toString('base64url')],jwks:{keys:[{...signing,kid:randomUUID(),alg:'RS256',use:'sig'}]}})
  app.use((req,res,next)=>{
    if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!==new URL(issuer).host||
       (req.headers.origin&&req.headers.origin!==issuer))return res.sendStatus(403)
    const auth=(req.headers.cookie||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith('auth-token='))
    if(auth.length>1)return res.sendStatus(403)
    res.locals.auth=auth[0]?.slice(11)
    next()
  })
  // Use only the original CRM login handler. In particular do not expose
  // the fixture's old organization-wide configuration endpoint.
  const {syntheticCrmAdapter}=await import('../scripts/synthetic-crm-adapter.mjs')
  const crm=syntheticCrmAdapter({db,store,analytics,issuer})
  app.get('/login',(req,res)=>crm.page(req,res))
  app.post('/api/auth/login',express.raw({type:'application/json',limit:'4kb'}),async(req,res)=>{
    if(req.headers.origin!==issuer||!Buffer.isBuffer(req.body))return res.sendStatus(403)
    try{await crm.handle(req,res,req.body)}catch{res.sendStatus(503)}
  })
  app.use((req,res,next)=>{
    if(req.path==='/settings'||req.path==='/settings/ai-connections'||req.path.startsWith('/_next/')||req.path==='/api/auth/me'){
      return handleCRM(req,res)
    }
    next()
  })
  app.all(route,express.urlencoded({extended:false,limit:'2kb'}),async(req,res)=>{
    res.set({'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",'Referrer-Policy':'same-origin'})
    try{
      const token=res.locals.auth,actor=token&&await verifyToken(token)
      if(!actor||req.originalUrl!==route||!['GET','POST'].includes(req.method)) reject()
      const change=req.method==='POST'?req.body:null
      if(req.method==='POST'&&(req.headers.origin!==issuer||!change||
        Object.keys(change).length!==3||!clients.has(change.client))) reject()
      const controls=await store.controls({...actor,sessionVersion:tokenSessionVersion(actor)},token,change)
      if(change)return res.sendStatus(204)
      res.json(controls)
    }catch{res.sendStatus(403)}
  })
  // Force a new explicit interaction when one browser changes CRM principals.
  // Leave the provider's interaction/resume cookies intact.
  app.get('/oauth/authorize',(req,_res,next)=>{
    const session=core.provider.cookieName('session')
    if(req.headers.cookie) req.headers.cookie=req.headers.cookie.split(';').map(s=>s.trim())
      .filter(s=>!s.startsWith(session+'=')&&!s.startsWith(session+'.sig=')).join('; ')
    next()
  })
  app.use(core.app)
  return {app,close}
}

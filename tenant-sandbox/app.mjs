// Separate loopback application. No dependency from the deployed pilot or CRM.
import express from 'express'
import { tools } from '../current/tools.mjs'
import { createReader } from '../current/reader.mjs'

import { createHash, randomBytes, randomUUID, generateKeyPairSync } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { createMcpApp } from '../src/lib/mcp/server.mjs'
import { McpPrivateStore } from '../src/lib/mcp/privateStore.mjs'
import { verifyToken, tokenSessionVersion } from '../src/lib/authToken.ts'
import { withPilotEligibility } from '../src/lib/mcp/pilotEligibility.ts'
import { createAnalyticsService } from '../src/lib/analytics/service.ts'
import { PostgresAnalyticsReleaseStore } from '../src/lib/analytics/releaseStore.ts'
import { AnalyticsError } from '../src/lib/analytics/policy.ts'

const clients = new Map([['synthetic-chatgpt','ChatGPT'], ['synthetic-claude','Claude']])
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const reject = () => { throw new AnalyticsError(403,'CONSENT_REQUIRED') }
const route = '/tenant-controls'
const binding = (p,client) => hash(['reports-v1',p.organizationId,p.id,client])
const levels=['off','reports','current']

// Keep organization eligibility, provider choice and the final OAuth consent separate.
// The existing core validates interaction, client, audience, session and PKCE.
class TenantStore extends McpPrivateStore {
  constructor(ledger,key,pins,check) {
    super(ledger,key,{requireConsent:true,consentPins:pins})
    this.policy='tenant-consent-loopback-v1'
    this.check=check
    this.consumeApproval=async(tx,p,client)=>{
      const approval=await this.requireProvider(tx,p,client)
      if(!p.nonce||approval.nonce!==p.nonce||(p.current&&approval.mode!=='current'))reject()
    }
  }
  // Index only the hash of the random connection id on each Grant. Never
  // scan/decrypt other organizations' OAuth artifacts to render statuses.
  adapter(){
    const Base=super.adapter(),db=this.db
    return class extends Base {
      async upsert(id,payload,ttl){
        await super.upsert(id,payload,ttl)
        if(this.model==='Grant' && payload.accountId){
          const digest=createHash('sha256').update(id).digest('hex')
          await db.$executeRaw`UPDATE mcp_private."Artifact" SET uid=${hash(payload.accountId)}
            WHERE model='Grant' AND key=${digest}`
        }
      }
    }
  }
  async connected(tx,p,client){
    const rows=await tx.$queryRaw`SELECT id FROM mcp_private."Connection" WHERE organization=${p.organizationId}
      AND actor=${p.id} AND session=${p.sessionVersion} AND client=${client}
      AND NOT revoked AND expires>statement_timestamp() LIMIT 21`
    if(rows.length>20) reject()
    if(!rows.length) return 'off'
    const keys=rows.map(row=>hash(row.id))
    const grants=await tx.$queryRaw`SELECT g.key,g.value FROM mcp_private."Artifact" g
      WHERE g.model='Grant' AND g.uid=ANY(${keys}::text[]) AND g.expires>statement_timestamp()
        AND EXISTS(SELECT FROM mcp_private."Artifact" t WHERE t.grant_key=g.key
          AND t.model IN ('AccessToken','RefreshToken') AND t.consumed IS NULL
          AND t.expires>statement_timestamp()) LIMIT 21`
    if(grants.length>20) reject()
    let granted='off'
    for(const row of grants){
      const g=this.open(row.value,'Grant:'+row.key)
      const scope=g.resources?.[this.resource]||''
      if(g.clientId!==client || !rows.some(item=>item.id===g.accountId) || !scope.split(' ').includes('analytics:read')) continue
      if(scope.split(' ').includes('crm.current:read'))return 'current'
      granted='reports'
    }
    return granted
  }
  async permission(tx,p,client) {
    if(!clients.has(client)) reject()
    const key=binding(p,client)
    const [row]=await tx.$queryRaw`SELECT value FROM mcp_private."Artifact"
      WHERE model='ProviderConsentV1' AND key=${key} AND expires>statement_timestamp()`
    return row ? this.open(row.value,'ProviderConsentV1:'+key) : null
  }
  async choice(p,client){
    const approval=await this.permission(this.db,p,client)
    const name=await this.check(p)
    if(!approval||approval.session!==p.sessionVersion)return {mode:'off',name}
    return {mode:approval.mode,nonce:approval.nonce,name}
  }
  async requireProvider(tx,p,client) {
    const approval=await this.permission(tx,p,client)
    if(!['reports','current'].includes(approval?.mode)||approval.session!==p.sessionVersion) reject()
    await this.check(p)
    return approval
  }
  async connection(id,tx=this.db) {
    const row=await super.connection(id,tx)
    if(row&&!row.revoked) await this.requireProvider(tx,{
      id:row.actor,organizationId:row.organization,sessionVersion:row.session
    },row.client)
    return row
  }
  async controls(p,token,change) {
    return this.locked(p.organizationId,async tx=>{
      const name=await this.check(p)
      if(!await this.enabled(p.organizationId,tx)) reject()
      const items=[]
      for(const [client,label] of clients){
        const prior=await this.permission(tx,p,client)
        const mode=prior?.session===p.sessionVersion&&levels.includes(prior.mode)?prior.mode:'off'
        const csrf=hash([route,token,client,mode,prior?.nonce])
        if(change?.client===client){
          if(change.csrf!==csrf || !levels.includes(change.mode)||change.mode===mode) reject()
          // Renewing consent must never revive an older account or refresh token.
          const stale=await tx.$queryRaw`UPDATE mcp_private."Connection" SET revoked=true
            WHERE organization=${p.organizationId} AND actor=${p.id} AND client=${client}
              AND NOT revoked AND expires>statement_timestamp() RETURNING id`
          for(const row of stale) await tx.$executeRaw`INSERT INTO mcp_private."ControlAudit" (organization,actor,kind,connection)
            VALUES (${p.organizationId},${p.id},'connection_revoked',${hash(row.id)})`
          const key=binding(p,client)
          const value=this.seal({mode:change.mode,session:p.sessionVersion,nonce:randomUUID(),
            time:Date.now()},'ProviderConsentV1:'+key)
          await tx.$executeRaw`INSERT INTO mcp_private."Artifact" (model,key,value,expires)
            VALUES ('ProviderConsentV1',${key},${value},statement_timestamp()+interval '365 days')
            ON CONFLICT (model,key) DO UPDATE SET value=excluded.value,expires=excluded.expires`
          await this.check(p)
        }
        const granted=!change&&mode!=='off'?await this.connected(tx,p,client):'off'
        items.push({client,label,mode,granted,connected:granted!=='off',csrf})
      }
      return {items,name,resource:this.resource}
    })
  }
}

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
  const store=new TenantStore(ledger,key,allowed,check)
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

import { createServer } from 'node:http'
import { readFileSync,appendFileSync,existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { createMcpApp } from '../../src/lib/mcp/server.mjs'
import { McpPrivateStore } from '../../src/lib/mcp/privateStore.mjs'
import { createAnalyticsService } from '../../src/lib/analytics/service.ts'
import { PostgresAnalyticsReleaseStore } from '../../src/lib/analytics/releaseStore.ts'
import { syntheticCrmAdapter } from '../synthetic-crm-adapter.mjs'
import { workControl,digest,writeJson } from './control.mjs'

if(process.env.MCP_ENABLED!=='true'||process.env.MCP_DATA_MODE!=='synthetic')throw Error('Explicit synthetic mode required')
const dir=process.env.WORK_PILOT_RUN_DIR||'.qa/work-pilot-v2';if(!['.qa/work-pilot-v2','.qa/work-pilot-v3'].includes(dir))throw Error('Unknown synthetic run');const config=JSON.parse(readFileSync(dir+'/config.json','utf8')),stateFile=dir+'/state.json'
if(config.provenance!=='fresh-work-pilot-v2-20261215'||config.crmUrl!=='postgresql://synthetic@127.0.0.1:55471/analytics_qa'||config.privateUrl!=='postgresql://synthetic@127.0.0.1:55471/analytics_release_qa')throw Error('Explicit fresh artificial DBs required')
const db=new PrismaClient({datasourceUrl:config.crmUrl+'?connection_limit=8&connect_timeout=3&pool_timeout=1&socket_timeout=3'}),ledger=new PrismaClient({datasourceUrl:config.privateUrl+'?connection_limit=8&connect_timeout=3&pool_timeout=1&socket_timeout=3'})
const store=new McpPrivateStore(ledger,config.privateKey),releases=new PostgresAnalyticsReleaseStore(ledger)
await releases.assertSeparateFrom(db)
const state=()=>JSON.parse(readFileSync(stateFile,'utf8'))
const actorAlias=org=>config.actors.find(a=>a.organizationId===org)?.alias||'unknown'
let events=0,app,crm,control,issuer,stopping=false
function record(kind,outcome,extra={}){if(++events>10000)throw Error('PILOT_AUDIT_LIMIT');appendFileSync(dir+'/operator-events.jsonl',JSON.stringify({id:randomUUID(),at:new Date().toISOString(),kind,outcome,...extra})+'\n',{mode:0o600})}
async function evidence(){
  const since=new Date(config.createdAt||0)
  const connections=await ledger.$queryRaw`SELECT id,organization,actor,client,revoked,created FROM mcp_private."Connection" WHERE created>=${since} ORDER BY created DESC LIMIT 100`
  const known=new Map(connections.map(c=>[digest(c.id),c]))
  const journal=await ledger.$queryRaw`SELECT id,connection,tool,outcome,created FROM mcp_private."Journal" WHERE created>=${since} ORDER BY id DESC LIMIT 500`
  const release=await ledger.$queryRaw`SELECT organization,payload->'cohorts'->'2026-11'->'leads_created' AS leads FROM analytics_private."Release" WHERE month='organization-v2' LIMIT 20`
  const flags=await ledger.$queryRaw`SELECT organization,enabled FROM mcp_private."Organization" LIMIT 20`
  const rows=journal.map(j=>{const c=known.get(j.connection);return {receiptId:j.id.toString(),at:j.created.toISOString(),tool:j.tool,outcome:j.outcome,connectionRef:c?digest(c.id).slice(0,20):null,clientId:c?.client||null,organization:c?actorAlias(c.organization):null,revokedNow:c?.revoked??null}})
  return {run:config.run,phase:state().phase,startedAt:state().startedAt||null,expiresAt:state().activeExpiresAt?new Date(state().activeExpiresAt).toISOString():null,
    provenance:'server_private_PostgreSQL_Journal_not_browser_claim',maximumRows:500,truncated:journal.length===500,
    organizations:config.actors.map(a=>({alias:a.alias,expectedLeads:a.expectedLeads,enabled:flags.find(f=>f.organization===a.organizationId)?.enabled||false,releasedLeads:release.find(r=>r.organization===a.organizationId)?.leads||null})),
    grants:connections.map(c=>({ref:digest(c.id).slice(0,20),organization:actorAlias(c.organization),clientId:c.client,revoked:c.revoked,created:c.created.toISOString()})),
    events:rows,operatorEvents:existsSync(dir+'/operator-events.jsonl')?readFileSync(dir+'/operator-events.jsonl','utf8').trim().split('\n').filter(Boolean).map(x=>JSON.parse(x)).slice(-100):[],
    interpretation:'Only analytics_catalog/analytics_summary allowed rows prove server tool execution. transport/init events, SDK probes and cached chat text do not prove a vendor call. Correlate UI, fresh grant/client, timestamp and marker; a public client ID alone is not cryptographic vendor identity.'}
}
async function stop(reason){
  if(stopping)return {phase:'stopping'};stopping=true
  const current=state();current.phase='stopping';writeJson(stateFile,current)
  let revoked=false
  try{
    for(const actor of config.actors)await store.configure(actor,false)
    const [remaining]=await ledger.$queryRaw`SELECT (SELECT count(*)::int FROM mcp_private."Connection" WHERE revoked=false) AS grants,(SELECT count(*)::int FROM mcp_private."Organization" WHERE enabled=true) AS organizations`
    revoked=remaining.grants===0&&remaining.organizations===0
  }catch{}
  record('stop',revoked?'revoked_verified':'revocation_unverified')
  const result={run:config.run,phase:'stopped',reason,stoppedAt:new Date().toISOString(),allGrantsRevoked:revoked,organizationsDisabled:revoked,evidence:await evidence().catch(()=>({unavailable:true}))}
  writeJson(dir+'/stop-receipt.json',result)
  writeJson(stateFile,{...state(),phase:'stopped',stop:true,networkStopNotBefore:Date.now()+5000})
  return result
}
function initialize(){
  const current=state();if(!current.issuer)return
  const parsed=new URL(current.issuer);if(parsed.protocol!=='https:'||parsed.origin!==current.issuer||!parsed.hostname.endsWith('.trycloudflare.com'))throw Error('Unexpected public issuer')
  issuer=parsed.origin;process.env.MCP_CRM_ORIGIN=issuer
  const analytics=createAnalyticsService(db,releases)
  app=createMcpApp({enabled:true,issuer,clients:config.clients,cookieKeys:config.cookieKeys,jwks:config.jwks,store,analytics,trustedProxySecret:config.proxySecret}).app
  crm=syntheticCrmAdapter({db,store,analytics,issuer})
  control=workControl({config,stateFile,issuer,evidence,stop,record})
}
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(JSON.stringify(value))}
const server=createServer(async(req,res)=>{
  try{
    if(!issuer)initialize();if(!issuer)return send(res,503,{error:'PREPARING'})
    const current=state(),path=new URL(req.url,issuer).pathname
    if(req.headers.host!==new URL(issuer).host||req.headers['x-forwarded-proto']!=='https')return send(res,403,{error:'CANONICAL_HTTPS_REQUIRED'})
    // Authenticating the ingress never trusts user supplied forwarded secrets.
    delete req.headers.forwarded;delete req.headers['x-legalhub-proxy'];delete req.headers['x-forwarded-for']
    req.headers['x-forwarded-host']=new URL(issuer).host;req.headers['x-forwarded-proto']='https'
    if(path.startsWith('/oauth/')||path.startsWith('/consent/'))res.on('finish',()=>{try{record(path.startsWith('/consent/')?'consent_http':'oauth_http','completed',{method:req.method,status:res.statusCode,originClass:!req.headers.origin?'missing':req.headers.origin===issuer?'same':req.headers.origin==='null'?'opaque_null':'cross_origin',fetchSite:['same-origin','same-site','cross-site','none'].includes(req.headers['sec-fetch-site'])?req.headers['sec-fetch-site']:'missing'})}catch{}})
    const ip=String(req.headers['cf-connecting-ip']||'unknown').slice(0,64),bucket=path==='/api/auth/login'?'login':path==='/work/unlock'?'unlock':'edge'
    await store.quota('work:'+bucket+':'+digest(ip),bucket==='login'?20:bucket==='unlock'?5:240)
    if(path==='/synthetic-health')return send(res,200,{synthetic:true,phase:current.phase,active:current.phase==='active',expiresAt:current.activeExpiresAt?new Date(current.activeExpiresAt).toISOString():null,armExpiresAt:new Date(current.armExpiresAt).toISOString()})
    if(path==='/'&&req.method==='GET'){res.writeHead(303,{Location:'/work','Cache-Control':'no-store'});return res.end()}
    if(control.page(req,res))return
    if(path==='/mcp'||path.startsWith('/oauth/')||path.startsWith('/.well-known/')||path.startsWith('/consent/')){
      if(current.phase!=='active'||Date.now()>=current.activeExpiresAt)return send(res,503,{error:'TRIAL_NOT_ACTIVE'})
      if(path==='/mcp')res.on('finish',()=>{try{record('mcp_http',res.statusCode===401?'denied':'completed',{status:res.statusCode})}catch{}})
      req.headers['x-legalhub-proxy']=config.proxySecret;return app(req,res)
    }
    let body
    if(req.method!=='GET'&&req.method!=='HEAD'){
      if(req.headers.origin!==issuer)return send(res,403,{error:'CSRF_REJECTED'})
      const chunks=[];let size=0
      for await(const chunk of req){size+=chunk.length;if(size>4096)return send(res,413,{error:'REQUEST_LIMIT'});chunks.push(chunk)}body=Buffer.concat(chunks)
    }
    if(await control.handle(req,res,body?.toString('utf8')))return
    if(current.phase!=='active'||Date.now()>=current.activeExpiresAt)return send(res,503,{error:'TRIAL_NOT_ACTIVE'})
    if(path==='/dashboard'||path==='/settings'){res.writeHead(303,{Location:'/settings/ai-connections','Cache-Control':'no-store'});return res.end()}
    if(!['/login','/settings/ai-connections','/api/auth/login','/api/auth/me','/api/auth/logout','/api/mcp-connections'].includes(path))return send(res,404,{error:'SYNTHETIC_ROUTE_UNAVAILABLE'})
    if(path==='/api/auth/login'&&req.method==='POST'){
      const value=JSON.parse(body?.toString('utf8')||'null')
      if(!value||Object.keys(value).sort().join(',')!=='email,password'||typeof value.email!=='string'||value.email.length>256||typeof value.password!=='string'||value.password.length>256)return send(res,400,{error:'INVALID_LOGIN'})
    }
    if(['/api/auth/login','/api/auth/logout','/api/mcp-connections'].includes(path)&&req.method==='POST')res.on('finish',()=>{try{record(path==='/api/mcp-connections'?'crm_connection_control':path==='/api/auth/login'?'crm_password_login':'crm_logout','completed',{status:res.statusCode})}catch{}})
    if((req.method==='GET'||req.method==='HEAD')&&crm.page(req,res))return
    if(await crm.handle(req,res,body))return
    send(res,405,{error:'METHOD_NOT_ALLOWED'})
  }catch(error){if(!res.headersSent)send(res,error?.status===429?429:503,{error:error?.status===429?'RATE_LIMITED':'SYNTHETIC_REQUEST_UNAVAILABLE'});else res.destroy()}
})
server.requestTimeout=10000;server.headersTimeout=5000;server.keepAliveTimeout=5000
server.listen(3122,'127.0.0.1')
setInterval(()=>{try{const current=state();if(current.phase==='active'&&Date.now()>=current.activeExpiresAt)void stop('active_expiry')}catch{}},1000).unref()

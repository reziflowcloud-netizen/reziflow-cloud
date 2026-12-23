import { createServer } from 'node:http'
import { readFileSync,writeFileSync,existsSync,watchFile } from 'node:fs'
import { PrismaClient } from '@prisma/client'
import { createMcpApp } from '../src/lib/mcp/server.mjs'
import { McpPrivateStore } from '../src/lib/mcp/privateStore.mjs'
import { createAnalyticsService } from '../src/lib/analytics/service.ts'
import { PostgresAnalyticsReleaseStore } from '../src/lib/analytics/releaseStore.ts'
import { syntheticCrmAdapter } from './synthetic-crm-adapter.mjs'

// Test-only reverse proxy. No .env loading or endpoint/database fallback.
if(process.env.MCP_DATA_MODE!=='synthetic'||process.env.MCP_ENABLED!=='true')throw Error('Synthetic integration not explicitly enabled')
const configPath=process.env.MCP_SYNTHETIC_CONFIG_FILE||'.qa/synthetic-pilot.json'
const config=JSON.parse(readFileSync(configPath,'utf8'))
const crmUrl=new URL(config.crmUrl),privateUrl=new URL(config.privateUrl)
for(const [url,name] of [[crmUrl,'/analytics_qa'],[privateUrl,'/analytics_release_qa']]){
  if(url.hostname!=='127.0.0.1'||url.port!=='55470'||url.pathname!==name||url.username!=='synthetic'||url.password||url.search||url.hash)throw Error('Fresh loopback QA databases required')
}
if(config.provenance!=='fresh-empty-cluster-20261215')throw Error('Missing synthetic provenance')
const expires=Date.parse(config.expiresAt)
if(!Number.isFinite(expires)||expires<=Date.now()||expires-Date.now()>91*60000)throw Error('Pilot must expire within90 minutes')
const db=new PrismaClient({datasourceUrl:crmUrl.href})
for(const [name,value] of Object.entries({connection_limit:'8',connect_timeout:'3',pool_timeout:'1',socket_timeout:'3',options:'-c statement_timeout=3000 -c lock_timeout=500'}))privateUrl.searchParams.set(name,value)
const ledger=new PrismaClient({datasourceUrl:privateUrl.href}),store=new McpPrivateStore(ledger,config.privateKey),releases=new PostgresAnalyticsReleaseStore(ledger)
await releases.assertSeparateFrom(db)
let state={issuer:config.issuer,ready:config.ready===true},mcp,crm,stopped=false
function initialize(){
  if(!state.issuer)return
  const issuer=new URL(state.issuer)
  if(issuer.protocol!=='https:'||issuer.origin!==state.issuer||!issuer.hostname.endsWith('.trycloudflare.com'))throw Error('Unexpected public pilot issuer')
  process.env.MCP_CRM_ORIGIN=issuer.origin
  const analytics=createAnalyticsService(db,releases)
  mcp=createMcpApp({enabled:true,issuer:issuer.origin,clients:config.clients,cookieKeys:config.cookieKeys,jwks:config.jwks,store,analytics,trustedProxySecret:config.proxySecret}).app
  crm=syntheticCrmAdapter({db,store,analytics,issuer:issuer.origin})
}
initialize()
function send(res,status,value){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(JSON.stringify(value))}
async function shutdown(){
  if(stopped)return;stopped=true;state.ready=false
  try{for(const actor of config.actors)await store.configure(actor,false)}catch{}
  server.close();await db.$disconnect();await ledger.$disconnect()
  writeFileSync('.qa/synthetic-stopped.json',JSON.stringify({stoppedAt:new Date().toISOString(),reason:'expiry_or_stop'}))
  process.exit(0)
}
const server=createServer(async(req,res)=>{
  try{
    if(stopped||Date.now()>=expires)return send(res,410,{error:'SYNTHETIC_PILOT_EXPIRED'})
    const control=JSON.parse(readFileSync('.qa/synthetic-control.json','utf8'))
    if(control.stop)return void shutdown()
    if(!state.issuer&&control.issuer){state.issuer=control.issuer;initialize()}
    state.ready=control.ready===true
    if(!state.issuer)return send(res,503,{error:'SYNTHETIC_PILOT_PREPARING'})
    const base=new URL(state.issuer)
    if(req.headers.host!==base.host||req.headers['x-forwarded-proto']!=='https')return send(res,403,{error:'CANONICAL_HTTPS_REQUIRED'})
    const path=new URL(req.url,state.issuer).pathname
    if(path==='/synthetic-health')return send(res,200,{synthetic:true,ready:state.ready,expiresAt:config.expiresAt})
    if(!state.ready)return send(res,503,{error:'SYNTHETIC_PILOT_PREPARING'})
    // Never preserve caller-controlled proxy authentication or forwarded fields.
    delete req.headers.forwarded;delete req.headers['x-legalhub-proxy'];delete req.headers['x-forwarded-for']
    req.headers['x-forwarded-host']=base.host;req.headers['x-forwarded-proto']='https';req.headers.host=base.host
    await store.quota('edge:'+base.host+':'+(req.headers['cf-connecting-ip']||'unknown'),path==='/api/auth/login'?20:240)
    if(path==='/mcp'||path.startsWith('/oauth/')||path.startsWith('/.well-known/')||path.startsWith('/consent/')){
      req.headers['x-legalhub-proxy']=config.proxySecret
      return mcp(req,res)
    }
    if(path==='/'||path==='/dashboard'||path==='/settings'){res.writeHead(303,{Location:'/settings/ai-connections','Cache-Control':'no-store'});return res.end()}
    const allowed=path==='/login'||path==='/settings/ai-connections'||['/api/auth/login','/api/auth/me','/api/auth/logout','/api/mcp-connections'].includes(path)
    if(!allowed)return send(res,404,{error:'SYNTHETIC_ROUTE_UNAVAILABLE'})
    let body
    if(req.method!=='GET'&&req.method!=='HEAD'){
      if(req.headers.origin!==state.issuer)return send(res,403,{error:'CSRF_REJECTED'})
      const chunks=[];let size=0
      for await(const chunk of req){size+=chunk.length;if(size>4096)return send(res,413,{error:'REQUEST_LIMIT'});chunks.push(chunk)}
      body=Buffer.concat(chunks)
      if(path==='/api/auth/login'){
        const value=JSON.parse(body.toString('utf8'))
        if(!value||Object.keys(value).sort().join(',')!=='email,password'||typeof value.email!=='string'||value.email.length>256||typeof value.password!=='string'||value.password.length>256)return send(res,400,{error:'INVALID_LOGIN'})
      }
    }
    if((req.method==='GET'||req.method==='HEAD')&&crm.page(req,res))return
    if(await crm.handle(req,res,body))return
    send(res,405,{error:'METHOD_NOT_ALLOWED'})
  }catch{if(!res.headersSent)send(res,503,{error:'SYNTHETIC_REQUEST_UNAVAILABLE'});else res.destroy()}
})
server.requestTimeout=10000;server.headersTimeout=5000;server.keepAliveTimeout=5000
server.listen(3120,'127.0.0.1',()=>console.log('Synthetic gateway listening on loopback; request logging disabled'))
setTimeout(shutdown,Math.max(1,expires-Date.now()))
watchFile('.qa/synthetic-control.json',{interval:1000},()=>{try{if(JSON.parse(readFileSync('.qa/synthetic-control.json','utf8')).stop)void shutdown()}catch{}})
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,shutdown)

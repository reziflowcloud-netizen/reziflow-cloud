import {sessionPool,receiptPool} from './session-pool.mjs'
import {tenantServer} from './tenant-mcp.mjs'
import {tools} from '../current/tools.mjs'
import {createRemoteReader} from '../current/https-client.mjs'
import {createPrivateKey,createPublicKey} from 'node:crypto'
import privateDriver from './generated-private/index.js'
import {strictUrl,hostedTransportRouteHash} from '../src/lib/mcp/hostedProfile.mjs'
import {approve,deliveryIdentity} from './pilot.mjs'
import {decisionClient,deny,nonce,trusted} from './protocol.mjs'
import {protectedTransaction,privateFacade,lockedProjection,validateProjection,catalogFor,summaryFor} from './ledger.mjs'
import {HostedMcpPrivateStore} from '../src/lib/mcp/hostedProfileAdmission.mjs'
import {createMcpApp} from '../src/lib/mcp/server.mjs'

async function ask(origin,packet){
  const res=await fetch(origin+'/decision',{method:'POST',body:packet,redirect:'error',
    credentials:'omit',signal:AbortSignal.timeout(2200)})
  if(!res.ok||!res.body)deny()
  let text=''
  for await(const part of res.body){text+=Buffer.from(part).toString();if(text.length>4096)deny()}
  return text
}

export function bridge(res,c){
  const id=nonce()
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
    'Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+id+"'; connect-src 'self'; form-action 'self' "+c.callbacks.map(u=>new URL(u).origin).join(' ')+"; frame-ancestors 'none'; base-uri 'none'"})
  res.end(`<!doctype html><body>Verifying consent<script nonce="${id}">
    (async()=>{
      const [uid,view,approve]=location.hash.slice(1).split('.')
      history.replaceState(null,'',location.pathname)
      if(!/^[-_a-zA-Z0-9]{20,128}$/.test(uid)||![view,approve].every(x=>/^[-_a-zA-Z0-9]{64,1800}$/.test(x)))throw Error()
      const path='${new URL(c.issuer).pathname}/consent/'+uid
      const result=await fetch(path,{headers:{'x-pilot-ticket':view},redirect:'error'})
      if(!result.ok)throw Error()
      const page=new DOMParser().parseFromString(await result.text(),'text/html')
      const form=page.querySelector('form')
      form.action=path
      const ticket=document.createElement('input')
      ticket.type='hidden';ticket.name='ticket';ticket.value=approve;form.append(ticket)
      document.body.replaceChildren(...page.body.childNodes)
    })().catch(()=>document.body.textContent='Consent expired or refused')
  </script>`)
}

export function privateRoute(input){
  const {attestation}=input
  const p=attestation.profile.private
  const session=p.transport?.kind==='supavisor-session'
  const url=session?strictUrl(input.privateUrl,attestation.privateRole,p.caSha256,false,p.transport):new URL(input.privateUrl)
  if(session&&(!/^[a-z0-9]{20}$/.test(p.transport.projectRef)||hostedTransportRouteHash(url,p.transport)!==p.routeHash))deny()
  for(const [k,v] of Object.entries({connection_limit:'1',sslmode:'require',sslaccept:'strict',connect_timeout:'2',pool_timeout:'2',socket_timeout:'5'})){
    if(url.searchParams.getAll(k).length!==1||url.searchParams.get(k)!==v)deny()
  }
  if(url.protocol!=='postgresql:'||!url.password||(!session&&url.username!==attestation.privateRole)||
    [...url.searchParams.keys()].some(k=>!['connection_limit','sslmode','sslaccept','sslcert','connect_timeout','pool_timeout','socket_timeout'].includes(k)))deny()
  return url.href
}
function driver(input){
  return new privateDriver.PrismaClient({datasourceUrl:privateRoute(input),log:[]})
}
export function start(input,shared){
  if(input?.config?.enabled!==true)return {serve:(_,res)=>{res.writeHead(404);res.end()}}
  if(Object.keys(process.env).some(k=>/DATABASE_URL|DIRECT_URL|CRM|JWT_SECRET|ANALYTICS_QA_URL/.test(k)))deny()
  const {config:c,attestation}=structuredClone(input)
  const {pin,issuer,crmOrigin}=c
  const ticket=input.policy!==undefined||c.pilot!==undefined||input.proof!==undefined?approve(input):null
  const base=decisionClient(c,packet=>ask(c.pilot?c.authorityOrigin:crmOrigin,packet),createPrivateKey(input.signing),createPublicKey(input.authority),ticket?.witness,ticket?.transition)
  const raw=shared??driver(input)
  const store=new HostedMcpPrivateStore(privateFacade(raw,attestation,ticket),input.encryption,{requireConsent:true,consumeApproval:c.pilot?base.consumeApproval:undefined,consentPins:new Map([
    [pin.organizationId,{consentActorId:pin.id,consentReference:c.consent}]
  ])})
  const currentTools=ticket&&c.current==='TestRezidents.current.v1'?{
    ...tools(createRemoteReader(c,createPrivateKey(input.signing),createPublicKey(input.authority))),
    audit(tx,key,name,outcome){
      if(!['crm_help','crm_query','crm_records'].includes(name)||!['allowed','denied'].includes(outcome))deny()
      const event=JSON.stringify({connection:key,tool:name,outcome,at:Date.now()})
      return tx.$executeRaw`INSERT INTO mcp_private."Artifact" (model,key,value,expires)
        VALUES ('CurrentJournalV1',${nonce()},${event},statement_timestamp()+interval '30 days')`
    }
  }:undefined
  const pilot=Object.freeze({...base,currentTools,
    consentUrl:(uid,client)=>crmOrigin+'/bridge?'+new URLSearchParams({uid,client}),
    async boundCatalog(tx,actor){
      if(actor.id!==pin.id||actor.organizationId!==pin.organizationId)deny()
      return catalogFor(await lockedProjection(tx,c))
    },
    async boundSummary(tx,actor,args){
      if(actor.id!==pin.id||actor.organizationId!==pin.organizationId)deny()
      return summaryFor(await lockedProjection(tx,c),args)
    }})
  const guard=req=>trusted(req,issuer)&&!/(auth-token|legalhub-mcp-session|__Host-crm)=/.test(req.headers.cookie||'')
  const clients=c.clients.map((client_id,i)=>({client_id,redirect_uris:[c.callbacks[i]],response_types:['code'],
    grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'}))
  const {app}=createMcpApp({enabled:true,issuer,pathPrefix:'/api/legalhub',clients,
    cookieKeys:input.cookies,jwks:input.jwks,store,analytics:pilot,servingAuthority:pilot,ingressGuard:guard})
  async function status(req,res){
    try{
      if(req.method!=='POST'||req.headers['content-type']!=='application/json')deny()
      let text=''
      for await(const part of req){text+=part;if(text.length>4096)deny()}
      const {id,ticket}=JSON.parse(text)
      if(!/^[a-f0-9]{64}$/.test(id))deny()
      const actor=await base.login(ticket,'status:'+id,c.clients[0],false)
      const result=await store.locked(pin.organizationId,async tx=>{
        const state=['disconnected','disconnected']
        if(!await store.enabled(pin.organizationId,tx))return state
        // At most 20 active pilot connections. A CRM consent row alone
        // does not prove that the OAuth code was ever exchanged.
        const connections=await tx.$queryRaw`SELECT id,client FROM mcp_private."Connection"
          WHERE organization=${pin.organizationId} AND actor=${pin.id} AND session=${actor.sessionVersion}
            AND NOT revoked AND expires>statement_timestamp() LIMIT 21`
        if(connections.length>20)deny()
        if(!connections.length)return state
        const grants=await tx.$queryRaw`SELECT g.key,g.value FROM mcp_private."Artifact" g
          WHERE g.model='Grant' AND g.uid IS NULL AND g.expires>statement_timestamp()
            AND EXISTS (SELECT FROM mcp_private."Artifact" t WHERE t.grant_key=g.key
              AND t.model IN ('AccessToken','RefreshToken') AND t.consumed IS NULL
              AND t.expires>statement_timestamp()) LIMIT 101`
        if(grants.length>100)deny()
        for(const row of grants){
          const grant=store.open(row.value,'Grant:'+row.key)
          const i=c.clients.indexOf(grant.clientId)
          if(i<0||!connections.some(x=>x.id===grant.accountId&&x.client===grant.clientId))continue
          const scopes=(grant.resources?.[issuer+'/mcp']||'').split(' ')
          if(!scopes.includes('analytics:read'))continue
          if(state[i]!=='current')state[i]=scopes.includes('crm.current:read')?'current':'reports'
        }
        return state
      })
      res.setHeader('Content-Type','application/json')
      res.end(JSON.stringify({chatgpt:result[0],claude:result[1]}))
    }catch{res.writeHead(403);res.end()}
  }
  async function revoke(req,res){
    try{
      if(req.method!=='POST'||req.headers['content-type']!=='application/json')deny()
      let text=''
      for await(const part of req){text+=part;if(text.length>4096)deny()}
      const {id,client,ticket}=JSON.parse(text)
      if(!/^[a-f0-9]{64}$/.test(id)||!c.clients.includes(client))deny()
      const actor=await base.login(ticket,'revoke:'+id,client,true)
      await store.locked(pin.organizationId,async tx=>{
        await base.consumeApproval(tx,actor,client)
        const n=await tx.$executeRaw`UPDATE mcp_private."Connection" SET revoked=true
          WHERE organization=${pin.organizationId} AND actor=${pin.id} AND client=${client} AND NOT revoked`
        if(n)await tx.$executeRaw`INSERT INTO mcp_private."ControlAudit" (organization,actor,kind,connection)
          VALUES (${pin.organizationId},${pin.id},'connection_revoked',${id})`
      })
      res.writeHead(204)
    }catch{res.writeHead(403)}
    res.end()
  }
  let tenants
  function serve(req,res){
    try{ticket?.assertFresh()}catch{console.error('MCP_UNAVAILABLE freshness');res.writeHead(503);return res.end()}
    if(!guard(req)){res.writeHead(403);return res.end()}
    if(req.url.startsWith('/api/legalhub/organizations/')){
      if(!ticket||c.tenantAccess?.enabled!==true){res.writeHead(404);return res.end()}
      tenants??=tenantServer(input,privateFacade(raw,attestation,ticket),guard,bridge)
      return tenants(req,res)
    }
    if(currentTools&&req.url==='/api/legalhub/client-status')return status(req,res)
    if(currentTools&&req.url==='/api/legalhub/revoke-client')return revoke(req,res)
    if(req.url==='/api/legalhub/bridge'&&req.method==='GET')return bridge(res,c)
    return app(req,res)
  }
  async function preflight(){
    if(!ticket)deny()
    return store.locked(pin.organizationId,async tx=>{
      if(!await store.enabled(pin.organizationId,tx))deny()
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${pin.organizationId},0))`
      const rows=await tx.$queryRaw`SELECT payload FROM analytics_private."Release" WHERE organization=${pin.organizationId} AND month='synthetic-projection-v2'`
      validateProjection(rows,c)
      return true
    })
  }
  return {serve,raw,store,preflight}
}
// One shared pool per isolate. Fetch one immutable pair before dispatch.
// Never retry a request or serve a previous pair on a failed read.
let current,sessions,accepted
async function resolvePilot(input,pool,{project,deployment},mark,res){
  const [row]=await protectedTransaction(receiptPool(pool,res),async tx=>{
    await tx.$executeRawUnsafe('SET LOCAL search_path=pg_catalog,pg_temp')
    return tx.$queryRaw`SELECT packet FROM pilot_control.receipt
      WHERE project=${project} AND deployment=${deployment}
      AND EXISTS(SELECT FROM pg_class c WHERE c.oid='pilot_control.receipt'::regclass
        AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity
        AND pg_get_userbyid(c.relowner)<>current_user
        AND NOT has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES')
        AND NOT has_table_privilege(current_user,c.oid,'DELETE,TRUNCATE,TRIGGER'))
      AND current_user=session_user AND current_user=${input.attestation.privateRole}
      AND NOT EXISTS(SELECT FROM pg_roles WHERE rolname=current_user AND
        (rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication))`
  })
  if(!row)deny()
  if(accepted){
    if(row.packet!==accepted.packet)deny()
    return accepted.app
  }
  mark("proof")
  const app=start({...input,proof:JSON.parse(row.packet)},pool)
  mark("preflight")
  await app.preflight()
  accepted={app,packet:row.packet}
  return app
}
export default async function handle(req,res){
  let phase="identity"
  try{
    if(process.env.MCP_ENABLED!=='true'){res.writeHead(404);return res.end()}
    const input=JSON.parse(process.env.MCP_SERVING_CONFIG)
    const pilot=input.config?.pilot!==undefined||input.policy!==undefined
    if(pilot&&(input.proof!==undefined||input.config.enabled!==true||input.policy!=='TestRezidents.private.v1'))deny()
    if(!pilot&&input.config?.enabled!==true){res.writeHead(404);return res.end()}
    const identity=pilot?deliveryIdentity():null
    sessions??=sessionPool(driver(input))
    return await sessions.request(res,async pool=>{
      phase="receipt"
      const app=pilot?await resolvePilot(input,pool,identity,value=>{phase=value},res):(current??=start(input,pool))
      phase="serve"
      return app.serve(req,res)
    })
  }catch(error){
    // Only fixed stage names and validated database error classes, never messages or payloads.
    const code=error?.errorCode??error?.code
    const db=error?.meta?.code
    console.error('MCP_UNAVAILABLE',phase,/^P[0-9]{4}$/.test(code)?String(code):'-',/^[0-9A-Z]{5}$/.test(db)?String(db):'-')
    if(!res.headersSent)res.writeHead(503)
    res.end()
  }
}

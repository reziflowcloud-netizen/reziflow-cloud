import {createPrivateKey,createPublicKey} from 'node:crypto'
import privateDriver from './generated-private/index.js'
import {approve} from './pilot.mjs'
import {decisionClient,deny,nonce,trusted} from './protocol.mjs'
import {privateFacade,lockedProjection,validateProjection} from './ledger.mjs'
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

function bridge(res,c){
  const id=nonce()
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
    'Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+id+"'; connect-src 'self'; form-action 'self' "+c.callbacks.map(u=>new URL(u).origin).join(' ')+"; frame-ancestors 'none'; base-uri 'none'"})
  res.end(`<!doctype html><body>Verifying consent<script nonce="${id}">
    (async()=>{
      const [uid,view,approve]=location.hash.slice(1).split('.')
      history.replaceState(null,'',location.pathname)
      if(!/^[-_a-zA-Z0-9]{20,128}$/.test(uid)||![view,approve].every(x=>/^[a-f0-9]{64}$/.test(x)))throw Error()
      const path='/api/legalhub/consent/'+uid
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

export function start(input){
  if(input?.config?.enabled!==true)return {serve:(_,res)=>{res.writeHead(404);res.end()}}
  if(Object.keys(process.env).some(k=>/DATABASE_URL|DIRECT_URL|CRM|JWT_SECRET|ANALYTICS_QA_URL/.test(k)))deny()
  const {config:c,attestation}=structuredClone(input)
  const {pin,issuer,crmOrigin}=c
  const ticket=input.policy!==undefined||c.pilot!==undefined||input.proof!==undefined?approve(input):null
  const base=decisionClient(c,packet=>ask(crmOrigin,packet),createPrivateKey(input.signing),createPublicKey(input.authority),ticket?.witness)
  const url=new URL(input.privateUrl)
  for(const [k,v] of Object.entries({connection_limit:'1',sslmode:'require',sslaccept:'strict',connect_timeout:'2',pool_timeout:'2',socket_timeout:'5'})){
    if(url.searchParams.getAll(k).length!==1||url.searchParams.get(k)!==v)deny()
  }
  if(url.protocol!=='postgresql:'||!url.password||url.username!==attestation.privateRole||
    [...url.searchParams.keys()].some(k=>!['connection_limit','sslmode','sslaccept','sslcert','connect_timeout','pool_timeout','socket_timeout'].includes(k)))deny()
  const raw=new privateDriver.PrismaClient({datasourceUrl:url.href,log:[]})
  const store=new HostedMcpPrivateStore(privateFacade(raw,attestation,ticket),input.encryption,{requireConsent:true,consentPins:new Map([
    [pin.organizationId,{consentActorId:pin.id,consentReference:c.consent}]
  ])})
  const pilot=Object.freeze({...base,
    consentUrl:(uid,client)=>crmOrigin+'/bridge?'+new URLSearchParams({uid,client}),
    async boundSummary(tx,actor,args){
      if(actor.id!==pin.id||actor.organizationId!==pin.organizationId||args.metric!=='summary')deny()
      const current=await lockedProjection(tx,c)
      if(current.month!==args.month)deny()
      return current
    }})
  const guard=req=>trusted(req,issuer)&&!/(auth-token|legalhub-mcp-session|__Host-crm)=/.test(req.headers.cookie||'')
  const clients=c.clients.map((client_id,i)=>({client_id,redirect_uris:[c.callbacks[i]],response_types:['code'],
    grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'}))
  const {app}=createMcpApp({enabled:true,issuer,pathPrefix:'/api/legalhub',clients,
    cookieKeys:input.cookies,jwks:input.jwks,store,analytics:pilot,servingAuthority:pilot,ingressGuard:guard})
  function serve(req,res){
    try{ticket?.assertFresh()}catch{res.writeHead(503);return res.end()}
    if(!guard(req)){res.writeHead(403);return res.end()}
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
let current
export default function handle(req,res){
  try{
    current??=start(process.env.MCP_ENABLED==='true'?JSON.parse(process.env.MCP_SERVING_CONFIG):null)
    return current.serve(req,res)
  }catch{res.writeHead(503);res.end()}
}

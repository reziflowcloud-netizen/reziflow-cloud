import {createHmac} from 'node:crypto'
import {TenantStore} from './tenant-store.mjs'
import {tools} from '../current/tools.mjs'
import {queryResult,pageResult} from '../current/contract.mjs'
import {deny,digest,nonce} from './protocol.mjs'
import {ANALYTICS_CATALOG,analyticsPeriod} from '../src/lib/analytics/policy.ts'
import {createMcpApp} from '../src/lib/mcp/server.mjs'
import {credentials,exchange,issuer,prefix,route,clients,tenantRedirects,management,unpack,reply} from './tenant-protocol.mjs'

const admissionKey=org=>digest(['admission-v1',org])
const principal=({id,organizationId,sessionVersion})=>({id,organizationId,sessionVersion})
const ticketKey=(raw,uid,client,approve)=>digest(['tenant-ticket',raw,uid,client,approve])
class OrganizationStore extends TenantStore{
  async admitted(org,tx=this.db){
    const key=admissionKey(org)
    const [row]=await tx.$queryRaw`SELECT value FROM mcp_private."Artifact"
      WHERE model='TenantAdmissionV1' AND key=${key} AND expires>statement_timestamp()`
    if(!row)return null
    const pin=this.keys.checkPin(this.open(row.value,'TenantAdmissionV1:'+key))
    if(pin.organizationId!==org)deny()
    return pin
  }
  async enabled(org,tx=this.db){return Boolean(await this.admitted(org,tx))}
  async issue({actor,client,uid}){
    return this.locked(actor.organizationId,async tx=>{
      await this.requireProvider(tx,actor,client)
      const pair=[nonce(),nonce()]
      for(const [index,secret] of pair.entries()){
        const key=ticketKey(secret,uid,client,index===1)
        const value=this.seal(actor,'TenantTicketV1:'+key)
        await tx.$executeRaw`INSERT INTO mcp_private."Artifact" (model,key,value,expires)
          VALUES ('TenantTicketV1',${key},${value},now()+interval '3 minutes')`
      }
      return pair
    })
  }
  async login(raw,uid,client,approve){
    if(typeof raw!=='string'||!/^[a-f0-9]{64}$/.test(raw)||!clients.has(client))deny()
    const key=ticketKey(raw,uid,client,approve)
    const [row]=await this.db.$queryRaw`UPDATE mcp_private."Artifact" SET consumed=1
      WHERE model='TenantTicketV1' AND key=${key} AND consumed IS NULL AND expires>statement_timestamp() RETURNING value`
    if(!row)deny()
    const actor=this.open(row.value,'TenantTicketV1:'+key)
    await this.requireProvider(this.db,actor,client)
    return actor
  }
  async admit({pin,enabled},requestNonce){
    this.keys.checkPin(pin)
    const {id,organizationId:org,reference}=pin,key=admissionKey(org)
    return this.locked(org,async tx=>{
      const prior=await this.admitted(org,tx)
      if(enabled?prior:(!prior||prior.id!==id||prior.reference!==reference))deny()
      const spent=await tx.$executeRaw`INSERT INTO mcp_private."Artifact" (model,key,value,expires)
        VALUES ('TenantOnceV1',${requestNonce},'spent',now()+interval '5 minutes') ON CONFLICT DO NOTHING`
      if(spent!==1)deny()
      // Changing eligibility never revives older connections or choices.
      for(const client of clients.keys()){
        await tx.$executeRaw`UPDATE mcp_private."Connection" SET revoked=true
          WHERE organization=${org} AND actor=${id} AND client=${client} AND NOT revoked`
        const binding=digest(['reports-v1',org,id,client])
        await tx.$executeRaw`DELETE FROM mcp_private."Artifact" WHERE model='ProviderConsentV1' AND key=${binding}`
      }
      if(enabled){
        const value=this.seal(pin,'TenantAdmissionV1:'+key)
        await tx.$executeRaw`INSERT INTO mcp_private."Artifact" (model,key,value,expires)
          VALUES ('TenantAdmissionV1',${key},${value},'infinity'::timestamptz)`
      }else await tx.$executeRaw`DELETE FROM mcp_private."Artifact" WHERE model='TenantAdmissionV1' AND key=${key}`
      await tx.$executeRaw`INSERT INTO mcp_private."ControlAudit" (organization,actor,kind,policy_version,reference)
        VALUES (${org},${id},${enabled?'org_enabled':'org_disabled'},'organization-v1',${reference})`
      return true
    })
  }
  async summary(tx,p,input){
    const org=p.organizationId,key=digest(['tenant-reports-v1',org])
    const [row]=await tx.$queryRaw`SELECT value FROM mcp_private."Artifact" WHERE model='TenantReleaseV1' AND key=${key}`
    let snapshot
    if(row)snapshot=this.open(row.value,'TenantReleaseV1:'+key)
    else{
      snapshot=await this.ask(p,{action:'snapshot'},tx)
      const value=this.seal(snapshot,'TenantReleaseV1:'+key)
      await tx.$executeRaw`INSERT INTO mcp_private."Artifact" (model,key,value,expires)
        VALUES ('TenantReleaseV1',${key},${value},'infinity'::timestamptz)`
    }
    const {month,metric,from,to}=analyticsPeriod(input,new Date(snapshot.asOf))
    const cohort=snapshot.cohorts[month]
    if(!cohort)deny()
    const metrics={...cohort,...snapshot.current}
    return {schemaVersion:'2',month,timezone:'Europe/Warsaw',from:from.toISOString(),toExclusive:to.toISOString(),asOf:snapshot.asOf,
      populations:{monthly:'records_created_in_selected_month_with_state_at_asOf',current:'all_records_existing_at_asOf;frozen_inventory;not_historical_organization_snapshot'},
      privacy:{minimumCell:5,policyVersion:'2',release:'immutable_organization_bundle',limitations:'joint_month_and_outside_window_complement_suppression;not_formal_differential_privacy;no_automatic_refresh'},
      metrics:metric==='summary'?metrics:{[metric]:metrics[metric]}}
  }
}

export function tenantServer(input,db,guard,bridge){
  const c=input.config,endpoint=issuer(c),keys=credentials(c,input.signing,c.tenantAccess)
  const store=new OrganizationStore(db,input.encryption,undefined,(p,tx)=>store.ask(p,{action:'authorize'},tx),clients)
  store.keys=keys
  store.resource=endpoint+'/mcp'
  store.policy='hosted-organizations-v1'
  store.ask=async(p,cmd,tx)=>{
    const pin=await store.admitted(p.organizationId,tx)
    if(!pin||pin.id!==p.id)deny()
    return exchange(keys,c.crmOrigin+route+'?tenant=1',{actor:principal(p),pin,cmd})
  }
  const descriptions=tools(()=>deny()).descriptions
  const currentTools={
    descriptions:{...descriptions,crm_query:descriptions.crm_query.replace('Synthetic current CRM.', 'Current CRM of the authorized organization.')},
    register(add){
      tools(()=>deny()).register((name,request,response,run)=>{
        if(name==='crm_help')return add(name,request,response,run)
        return add(name,request,response,async(p,input,tx,id)=>{
          const action=name==='crm_query'?'query':'records'
          const result=await store.ask(p,{action,input,connection:id},tx)
          return (action==='query'?queryResult:pageResult).parse(result)
        })
      })
    },
    async audit(tx,connection,tool,outcome){
      if(!['crm_help','crm_query','crm_records'].includes(tool)||!['allowed','denied'].includes(outcome))deny()
      const value=JSON.stringify({connection,tool,outcome,at:Date.now()})
      await tx.$executeRaw`INSERT INTO mcp_private."Artifact" (model,key,value,expires)
        VALUES ('CurrentJournalV1',${nonce()},${value},now()+interval '30 days')`
    }
  }
  const authority={issuer:endpoint,syntheticOnly:true,tenantMode:true,currentTools,
    consentUrl:(uid,client)=>c.crmOrigin+route+'?'+new URLSearchParams({uid,client}),
    login:store.login.bind(store),
    boundCatalog:async()=>({schemaVersion:'2',metrics:ANALYTICS_CATALOG}),
    boundSummary:store.summary.bind(store)}
  const registered=[...clients.keys()].map((client_id,i)=>({client_id,redirect_uris:tenantRedirects(client_id,c.callbacks[i]),response_types:['code'],
    grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'}))
  const {app}=createMcpApp({enabled:true,issuer:endpoint,pathPrefix:prefix,clients:registered,
    cookieKeys:input.cookies.map(k=>createHmac('sha256',k).update(endpoint).digest('hex')),
    jwks:input.jwks,store,analytics:authority,servingAuthority:authority,ingressGuard:guard})
  async function controls(req,res){
    if(req.method!=='POST'||req.headers.cookie||req.headers.authorization||req.headers.origin)deny()
    const chunks=[]
    let size=0
    for await(const part of req){if((size+=part.byteLength)>4096)deny();chunks.push(part)}
    const q=unpack(Buffer.concat(chunks).toString('utf8'),keys,endpoint+'/tenant-controls',management)
    const d=q.data
    let value
    if(d.action==='admission')value=await store.admit(d,q.nonce)
    if(d.action==='status'){
      const pin=await store.admitted(d.organizationId)
      value=pin?{id:pin.id,organizationId:pin.organizationId,reference:pin.reference}:null
    }
    if(d.action==='controls')value=await store.controls(d.actor,d.token,d.change)
    if(d.action==='issue')value=await store.issue(d)
    if(value===undefined)deny()
    res.end(reply(keys,q,value))
  }
  return async(req,res)=>{
    try{
      if(!guard(req))deny()
      res.setHeader('Cache-Control','no-store')
      if(req.url===prefix+'/tenant-controls')return await controls(req,res)
      if(req.url===prefix+'/bridge'&&req.method==='GET')return bridge(res,{...c,issuer:endpoint})
      return app(req,res)
    }catch{if(!res.headersSent)res.writeHead(403);res.end()}
  }
}

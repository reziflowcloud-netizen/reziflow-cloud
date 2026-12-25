import {tools} from './tools.mjs'
import {McpPrivateStore} from '../src/lib/mcp/privateStore.mjs'
import {createMcpApp} from '../src/lib/mcp/server.mjs'
import {AnalyticsError} from '../src/lib/analytics/policy.ts'
const deny=()=>{throw new AnalyticsError(403,'CURRENT_ACCESS_REFUSED')}
export class CurrentStore extends McpPrivateStore{
  policy='current-records-v1'
  async permitted(org,tx=this.db){
    const [row]=await tx.$queryRaw`SELECT consent_actor FROM mcp_private."Organization"
      WHERE organization=${org} AND enabled AND consent_version='current-records-v1'
      AND consent_at IS NOT NULL AND length(consent_reference)>0`
    return row?.consent_actor
  }
  async enabled(org,tx){return (await this.permitted(org,tx))>0}
}
export function gateway({enabled=false,issuer,db,storeKey,clients,cookieKeys,jwks,read}={}){
  if(!enabled)return createMcpApp({})
  const store=new CurrentStore(db,storeKey,{requireConsent:true})
  const authorize=async(p,tx)=>{
    if(await store.permitted(p.organizationId,tx)!==p.id||await read(p,{action:'authorize'})!==true)deny()
  }
  store.consumeApproval=(tx,p)=>authorize(p,tx)
  const analytics={
    syntheticData:true,authorize,catalog:authorize,
    get currentDetails(){return this},
    ...tools(read),
  }
  return createMcpApp({enabled:true,issuer,syntheticHttp:true,store,clients,cookieKeys,jwks,analytics})
}

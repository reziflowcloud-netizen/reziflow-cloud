import {z} from 'zod'
import {guide,topics} from './help.mjs'
import {McpPrivateStore} from '../src/lib/mcp/privateStore.mjs'
import {createMcpApp} from '../src/lib/mcp/server.mjs'
import {AnalyticsError} from '../src/lib/analytics/policy.ts'
import {querySchema} from './schema.mjs'
import {queryResult,pageInput,pageResult} from './contract.mjs'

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
    descriptions:{
      crm_help:'What can LegalHub do? Чем CRM поможет легализатору? Як вести справи? Jak pilnować terminów? Use overview for benefits and setup or choose a topic. Explain practical steps in the user language. Link to the relevant section or its general tutorial. Product facts only. Never infer tenant settings, legal deadlines, agency actions or actual records. For actual data use crm_query separately.',
      crm_query:'Synthetic current CRM. Interpret RU/UA/PL in the user language. У кого больше всего задолженности? / У кого найбільший борг? / Kto ma największe zadłużenie? cases, groupBy employee, balance debt. Compare debt per case, not net totals. Converted channels: leads, converted true, groupBy source. Monthly receipts: cases, date payment, month YYYY-MM. Report mismatches, currency, asOf and filters. Never infer past state. Use selection for follow-up. For a single group pass its exact key as group to crm_records. If the month or group is ambiguous ask first.',
      crm_records:'Покажи эти дела / Покажи ці справи / Pokaż te sprawy. Pass the exact selection returned by crm_query. Page using next. If stale run the original query again. Show only returned fields and CRM links.',
    },
    register(add){
      add('crm_help',z.strictObject({
        topic:z.enum(topics).optional(),lang:z.enum(['ru','ua','uk','pl']).optional(),
      }),z.strictObject({
        kind:z.literal('product_guide'),lang:z.string(),
        cards:z.array(z.strictObject({topic:z.string(),section:z.string(),video:z.string(),text:z.string()})),
      }),(_p,input)=>guide(input))
      add('crm_query',querySchema,queryResult,(p,input,_tx,connection)=>read(p,{action:'query',input,connection}))
      add('crm_records',pageInput,pageResult,(p,input,_tx,connection)=>read(p,{action:'records',input,connection}))
    },
  }
  return createMcpApp({enabled:true,issuer,syntheticHttp:true,store,clients,cookieKeys,jwks,analytics})
}

import { NextRequest,NextResponse } from 'next/server'
import { z } from 'zod'
import { getUser } from '@/lib/auth'
import { isConferenceDemoSession } from '@/lib/conferenceDemo'
import { mcpRuntime } from '@/lib/mcp/runtime'
import { AnalyticsError } from '@/lib/analytics/policy'
import {mcpHostingConfig} from '@/lib/mcp/hostingConfig.mjs'

export const dynamic='force-dynamic'
const command=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('configure'),enabled:z.boolean(),acknowledged:z.boolean().optional()}),
  z.strictObject({action:z.literal('revoke'),id:z.uuid()}),
])
async function context(){
  const user=await getUser()
  if(!user||isConferenceDemoSession(user))throw new AnalyticsError(403,'FORBIDDEN')
  if(process.env.MCP_ENABLED!=='true'||!['synthetic','production'].includes(process.env.MCP_DATA_MODE||''))throw new AnalyticsError(404,'INTEGRATION_UNAVAILABLE')
  const principal={id:Number(user.id),organizationId:String(user.organizationId||''),sessionVersion:Number(user.sessionVersion??0)}
  const hosted=mcpHostingConfig()
  if(hosted && !hosted.manifest.pilots.some(p=>p.organization===principal.organizationId && p.consentActorId===principal.id))
    throw new AnalyticsError(403,'FORBIDDEN')
  const runtime=await mcpRuntime();await runtime.analytics.catalog(principal)
  return {...runtime,principal,userRole:user.role}
}
function failure(error:unknown){return NextResponse.json({error:error instanceof AnalyticsError?error.code:'REQUEST_UNAVAILABLE'},{status:error instanceof AnalyticsError?error.status:503,headers:{'Cache-Control':'no-store'}})}
// Return only public OAuth parameters after the pilot and session checks.
function publicSetup() {
  const hosted = mcpHostingConfig()
  if (!hosted) return []
  const providers = [
    ['ChatGPT', 'https://chatgpt.com/connector_platform_oauth_redirect'],
    ['Claude', 'https://claude.ai/api/mcp/auth_callback'],
  ] as const
  const setup = providers.flatMap(([provider, callback]) => {
    const clients = hosted.manifest.clients.filter(c => c.redirect_uris.includes(callback))
    if (clients.length !== 1) return []
    return [{provider, clientId: clients[0].client_id, endpoint: hosted.issuer + '/mcp'}]
  })
  return setup.length === 2 && setup[0].clientId !== setup[1].clientId ? setup : []
}

export async function GET(){try{
  const {store,principal}=await context()
  const enabled=await store.enabled(principal.organizationId)
  return NextResponse.json({enabled,connections:await store.list(principal),setup:enabled ? publicSetup() : []},{headers:{'Cache-Control':'no-store'}})
}catch(error){return failure(error)}}
export async function POST(request:NextRequest){try{
  const hosted=mcpHostingConfig(),origin=hosted?.origin||process.env.MCP_CRM_ORIGIN
  if(!origin||request.headers.get('origin')!==origin)throw new AnalyticsError(403,'CSRF_REJECTED')
  if(Number(request.headers.get('content-length')||0)>2048)throw new AnalyticsError(400,'INVALID_QUERY')
  const body=await request.text();if(Buffer.byteLength(body)>2048)throw new AnalyticsError(400,'INVALID_QUERY')
  const parsed=command.safeParse(JSON.parse(body));if(!parsed.success)throw new AnalyticsError(400,'INVALID_QUERY')
  const {store,principal,userRole}=await context()
  await store.quota('settings:'+principal.organizationId+':'+principal.id,20)
  if(parsed.data.action==='configure'){
    let consent=null
    if(parsed.data.enabled&&hosted){
      const pilot=hosted.manifest.pilots.find(p=>p.organization===principal.organizationId)
      if(!['owner','admin'].includes(String(userRole))||!pilot||pilot.consentActorId!==principal.id||parsed.data.acknowledged!==true)throw new AnalyticsError(403,'OWNER_CONSENT_REQUIRED')
      consent={version:'aggregate-v1',reference:pilot.consentReference}
    }
    await store.configure(principal,parsed.data.enabled,consent)
  }
  else await store.revoke(principal,parsed.data.id)
  return NextResponse.json({ok:true},{headers:{'Cache-Control':'no-store'}})
}catch(error){return failure(error)}}

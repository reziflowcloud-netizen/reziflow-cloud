import { NextRequest,NextResponse } from 'next/server'
import { z } from 'zod'
import { getUser } from '@/lib/auth'
import { isConferenceDemoSession } from '@/lib/conferenceDemo'
import { mcpRuntime } from '@/lib/mcp/runtime'
import { AnalyticsError } from '@/lib/analytics/policy'

export const dynamic='force-dynamic'
const command=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('configure'),enabled:z.boolean()}),
  z.strictObject({action:z.literal('revoke'),id:z.uuid()}),
])
async function context(){
  const user=await getUser()
  if(!user||isConferenceDemoSession(user))throw new AnalyticsError(403,'FORBIDDEN')
  if(process.env.MCP_ENABLED!=='true'||process.env.MCP_DATA_MODE!=='synthetic')throw new AnalyticsError(404,'INTEGRATION_UNAVAILABLE')
  const principal={id:Number(user.id),organizationId:String(user.organizationId||''),sessionVersion:Number(user.sessionVersion??0)}
  const runtime=await mcpRuntime();await runtime.analytics.catalog(principal)
  return {...runtime,principal}
}
function failure(error:unknown){return NextResponse.json({error:error instanceof AnalyticsError?error.code:'REQUEST_UNAVAILABLE'},{status:error instanceof AnalyticsError?error.status:503,headers:{'Cache-Control':'no-store'}})}
export async function GET(){try{
  const {store,principal}=await context()
  return NextResponse.json({enabled:await store.enabled(principal.organizationId),connections:await store.list(principal)},{headers:{'Cache-Control':'no-store'}})
}catch(error){return failure(error)}}
export async function POST(request:NextRequest){try{
  const origin=process.env.MCP_CRM_ORIGIN
  if(!origin||request.headers.get('origin')!==origin)throw new AnalyticsError(403,'CSRF_REJECTED')
  if(Number(request.headers.get('content-length')||0)>2048)throw new AnalyticsError(400,'INVALID_QUERY')
  const body=await request.text();if(Buffer.byteLength(body)>2048)throw new AnalyticsError(400,'INVALID_QUERY')
  const parsed=command.safeParse(JSON.parse(body));if(!parsed.success)throw new AnalyticsError(400,'INVALID_QUERY')
  const {store,principal}=await context()
  await store.quota('settings:'+principal.organizationId+':'+principal.id,20)
  if(parsed.data.action==='configure')await store.configure(principal,parsed.data.enabled)
  else await store.revoke(principal,parsed.data.id)
  return NextResponse.json({ok:true},{headers:{'Cache-Control':'no-store'}})
}catch(error){return failure(error)}}

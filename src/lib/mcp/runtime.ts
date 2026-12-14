import { PrismaClient } from '@prisma/client'
import { prisma } from '../prisma'
import { createAnalyticsService } from '../analytics/service'
import { PostgresAnalyticsReleaseStore } from '../analytics/releaseStore'
import { McpPrivateStore } from './privateStore.mjs'

let singleton:ReturnType<typeof initialize>|undefined
function initialize(){
  if(process.env.MCP_ENABLED!=='true'||process.env.MCP_DATA_MODE!=='synthetic')throw new Error('MCP disabled')
  const crmTarget=new URL(process.env.DATABASE_URL||'about:blank')
  if(!['127.0.0.1','localhost'].includes(crmTarget.hostname)||crmTarget.port==='5432'||crmTarget.pathname!=='/analytics_qa')throw new Error('Synthetic CRM required')
  const raw=process.env.MCP_PRIVATE_DATABASE_URL,key=process.env.MCP_PRIVATE_KEY
  if(!raw||!key)throw new Error('Private synthetic store required')
  const target=new URL(raw)
  // Draft supports disposable local storage only. Hosting requires a reviewed change.
  if(!['127.0.0.1','localhost'].includes(target.hostname)||target.port==='5432'||!target.pathname.endsWith('_qa'))throw new Error('Synthetic private store required')
  target.searchParams.set('connection_limit','8');target.searchParams.set('connect_timeout','3');target.searchParams.set('pool_timeout','1')
  target.searchParams.set('socket_timeout','3');target.searchParams.set('options','-c statement_timeout=3000 -c lock_timeout=500')
  const ledger=new PrismaClient({datasourceUrl:target.href}),releases=new PostgresAnalyticsReleaseStore(ledger)
  return {store:new McpPrivateStore(ledger,key),analytics:createAnalyticsService(prisma,releases),assertSeparate:()=>releases.assertSeparateFrom(prisma)}
}
export async function mcpRuntime(){singleton??=initialize();await singleton.assertSeparate();return singleton}

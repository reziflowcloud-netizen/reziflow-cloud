import { readFileSync } from 'node:fs'
import { PrismaClient } from '@prisma/client'
import { createMcpApp } from '../src/lib/mcp/server.mjs'
import { McpPrivateStore } from '../src/lib/mcp/privateStore.mjs'
import { createAnalyticsService } from '../src/lib/analytics/service.ts'
import { PostgresAnalyticsReleaseStore } from '../src/lib/analytics/releaseStore.ts'

if(process.env.MCP_ENABLED!=='true'||process.env.MCP_DATA_MODE!=='synthetic'){console.log('MCP disabled');process.exit(0)}
for(const [name,path] of [['DATABASE_URL','/analytics_qa'],['MCP_PRIVATE_DATABASE_URL','/analytics_release_qa']]){
  const url=new URL(process.env[name]||'about:blank')
  if(url.hostname!=='127.0.0.1'||!url.port||url.port==='5432'||url.pathname!==path||url.search||url.hash)throw new Error('Only explicit loopback synthetic databases allowed')
}
if(!process.env.JWT_SECRET)throw new Error('Existing synthetic CRM session secret required')
const config=JSON.parse(readFileSync(process.env.MCP_SYNTHETIC_CONFIG_FILE||'.qa/mcp-synthetic.json','utf8'))
const issuer=process.env.MCP_ISSUER||'http://127.0.0.1:3120'
const privateUrl=new URL(process.env.MCP_PRIVATE_DATABASE_URL)
for(const [name,value] of Object.entries({connection_limit:'8',connect_timeout:'3',pool_timeout:'1',socket_timeout:'3',options:'-c statement_timeout=3000 -c lock_timeout=500'}))privateUrl.searchParams.set(name,value)
const crm=new PrismaClient({datasourceUrl:process.env.DATABASE_URL}),ledger=new PrismaClient({datasourceUrl:privateUrl.href})
const releases=new PostgresAnalyticsReleaseStore(ledger);await releases.assertSeparateFrom(crm)
const {app}=createMcpApp({enabled:true,issuer,syntheticHttp:issuer.startsWith('http://127.0.0.1:'),clients:config.clients,cookieKeys:config.cookieKeys,jwks:config.jwks,store:new McpPrivateStore(ledger,config.privateKey),analytics:createAnalyticsService(crm,releases)})
const port=Number(process.env.MCP_LISTEN_PORT||3120)
if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid local port')
const server=app.listen(port,'127.0.0.1',()=>console.log('Synthetic MCP listening on loopback; no Production endpoint'))
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(async()=>{await crm.$disconnect();await ledger.$disconnect();process.exit(0)}))

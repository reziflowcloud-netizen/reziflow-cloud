import { isMcpDemo } from '@/lib/mcp/demoPolicy'
import { redirect } from 'next/navigation'
import { getUser } from '@/lib/auth'
import { tenantFixture } from '../tenantFixture'
import TenantConnections from './TenantConnections'
import ConnectionsClient from './ConnectionsClient'
import {headers} from 'next/headers'
import {mcpHostingConfig} from '@/lib/mcp/hostingConfig.mjs'

export default async function ConnectionsPage(){
  const user=await getUser()
  if(!user||isMcpDemo(user)||!['owner','admin'].includes(String(user.role)))redirect('/settings')
  const tenant = await tenantFixture(user)
  if (tenant === false) redirect('/settings')
  if (tenant) return <TenantConnections />
  const hosted=mcpHostingConfig()
  if(hosted && !hosted.manifest.pilots.some(p=>p.organization===user.organizationId && p.consentActorId===Number(user.id)))
    return <ConnectionsClient available={false}/>
  if(hosted&&(await headers()).get('host')!==hosted.host)return <ConnectionsClient available={false} managementUrl={hosted.origin+'/settings/ai-connections'}/>
  return <ConnectionsClient available={process.env.MCP_ENABLED==='true'&&['synthetic','production'].includes(process.env.MCP_DATA_MODE||'')} canEnable={Boolean(hosted)||user.role==='owner'}/>
}

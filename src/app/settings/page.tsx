import { isMcpDemo } from '@/lib/mcp/demoPolicy'
import { mcpHostingConfig } from '@/lib/mcp/hostingConfig.mjs'
import { redirect } from 'next/navigation'
import { getUser } from '@/lib/auth'
import { isSystemAdmin } from '@/lib/organizationProvisioning'
import { isConferenceDemoSession } from '@/lib/conferenceDemo'
import { tenantFixture } from './tenantFixture'
import SettingsClient from './SettingsClient'

export default async function SettingsPage() {
  const user = await getUser()
  if (!user) redirect('/')
  const tenant = await tenantFixture(user)
  // A configuration problem in the optional integration must not block CRM settings.
  let pilot = false
  try {
    const hosted = mcpHostingConfig()
    pilot = hosted ? hosted.manifest.pilots.some(p=>p.organization===user.organizationId && p.consentActorId===Number(user.id))
      : process.env.MCP_DATA_MODE==='synthetic'
  } catch { pilot = false }
  return <SettingsClient canManageMcp={tenant ?? (pilot && process.env.MCP_ENABLED==='true'&&['synthetic','production'].includes(process.env.MCP_DATA_MODE||'')&&!isMcpDemo(user)&&['owner','admin'].includes(String(user.role)))} canManageAll={!isConferenceDemoSession(user) && isSystemAdmin(user)} canManageBilling={user.role === 'admin' || user.role === 'owner'} />
}

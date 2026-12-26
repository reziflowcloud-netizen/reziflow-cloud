import { redirect } from 'next/navigation'
import { getUser } from '@/lib/auth'
import { isSystemAdmin } from '@/lib/organizationProvisioning'
import { isConferenceDemoSession } from '@/lib/conferenceDemo'
import { canManageConnections } from '@/lib/mcp/connectionSettings'
import { canManageTenant } from '@/lib/mcp/tenantSettings'
import SettingsClient from './SettingsClient'

export default async function SettingsPage() {
  const user = await getUser()
  if (!user) redirect('/')
  return <SettingsClient canManageMcp={canManageConnections(user) || await canManageTenant(user)} canManageAll={!isConferenceDemoSession(user) && isSystemAdmin(user)} canManageBilling={user.role === 'admin' || user.role === 'owner'} />
}

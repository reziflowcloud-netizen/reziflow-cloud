import { redirect } from 'next/navigation'
import { getUser } from '@/lib/auth'
import { canManageConnections } from '@/lib/mcp/connectionSettings'
import { canManageTenant } from '@/lib/mcp/tenantSettings'
import TenantConnections from './TenantConnections'
import ConnectionsClient from './ConnectionsClient'

export default async function ConnectionsPage() {
  const user = await getUser()
  if (canManageConnections(user)) return <ConnectionsClient />
  if (await canManageTenant(user)) return <TenantConnections />
  redirect('/settings')
}

import { redirect } from 'next/navigation'
import { getUser } from '@/lib/auth'
import { canManageConnections } from '@/lib/mcp/connectionSettings'
import ConnectionsClient from './ConnectionsClient'

export default async function ConnectionsPage() {
  if (!canManageConnections(await getUser())) redirect('/settings')
  return <ConnectionsClient />
}

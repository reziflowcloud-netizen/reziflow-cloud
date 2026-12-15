import { redirect } from 'next/navigation'
import { getUser } from '@/lib/auth'
import { isConferenceDemoSession } from '@/lib/conferenceDemo'
import ConnectionsClient from './ConnectionsClient'

export default async function ConnectionsPage(){
  const user=await getUser()
  if(!user||isConferenceDemoSession(user)||!['owner','admin'].includes(String(user.role)))redirect('/settings')
  return <ConnectionsClient available={process.env.MCP_ENABLED==='true'&&['synthetic','production'].includes(process.env.MCP_DATA_MODE||'')} canEnable={user.role==='owner'}/>
}

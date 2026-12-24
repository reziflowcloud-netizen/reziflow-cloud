import {hostedProfileConfig} from './mcp/hostedProfile.mjs'
import {hostedProfileAuthRead,hostedProfileAppIngress,hostedPilotActor} from './mcp/hostedProfileAuth'
import {hostedProfileSessionCookieName} from './mcp/hostedProfileSession'
import {isMcpDemo} from './mcp/demoPolicy'
// src/lib/auth.ts
import { cookies } from 'next/headers'
import { prisma } from '@/lib/prisma'
import {isolatedPilotAuthRead} from '@/lib/mcp/isolatedPilotAuth'
import { isSessionVersionCurrent, signToken, verifyToken } from '@/lib/authToken'

export { signToken, verifyToken } from '@/lib/authToken'

export async function getUser() {
  const hosted=hostedProfileConfig()
  if(hosted&&!await hostedProfileAppIngress())return null
  const cookieStore = await cookies()
  const token = cookieStore.get(hostedProfileSessionCookieName())?.value
  if (!token) return null
  const payload = await verifyToken(token)
  const userId = Number(payload?.id)
  const organizationId = String(payload?.organizationId || '')
  if (!payload || !Number.isInteger(userId) || userId <= 0 || !organizationId) return null

  if(hosted&&(!hostedPilotActor(hosted,userId,organizationId)||isMcpDemo(payload)))return null
  const read=hosted?hostedProfileAuthRead:isolatedPilotAuthRead
  const current = await read(prisma,client=>client.user.findFirst({
    where: { id: userId, organizationId },
    select: { sessionVersion: true,...(hosted?{role:true,restrictedAccess:true,organization:{select:{status:true}}}:{}) },
  }))
  if (!current || !isSessionVersionCurrent(payload, current.sessionVersion)) return null
  if(hosted&&(!['owner','admin'].includes(String(current.role))||current.restrictedAccess||current.organization?.status!=='active'))return null
  return payload
}

export function getOrganizationId(user: any) {
  return String(user?.organizationId || 'org_default')
}

export async function requireAuth() {
  const user = await getUser()
  if (!user) {
    throw new Error('Unauthorized')
  }
  return user
}

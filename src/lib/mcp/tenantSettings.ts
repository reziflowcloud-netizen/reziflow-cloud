import { prisma } from '@/lib/prisma'
import { isMcpDemo } from './demoPolicy'
import { tenantEligible } from './tenantBridge.mjs'

type Actor = Record<string, unknown> | null

// The installed TestRezidents bridge keeps its own gate. Never fall through
// to the new issuer for any member of that organization.
export function tenantConfig() {
  if (process.env.MCP_BRIDGE_ENABLED !== 'true') return null
  try {
    const { config, tenantAccess } = JSON.parse(process.env.BRIDGE_CONFIG || '')
    if (tenantAccess?.enabled !== true || !tenantAccess.peer || config?.enabled !== true ||
        config.pilot !== 'TestRezidents' || !config.pin?.organizationId || !config.pin.id) return null
    return { pilot: config.pin.organizationId, origin: config.crmOrigin }
  } catch {
    return null
  }
}

export function tenantActor(user: Actor) {
  const config = tenantConfig()
  if (!config || !user || isMcpDemo(user) || user.role !== 'admin' || user.restrictedAccess === true ||
      !Number.isSafeInteger(user.id) || Number(user.id) <= 0 ||
      !Number.isSafeInteger(user.sessionVersion) || Number(user.sessionVersion) < 0 ||
      typeof user.organizationId !== 'string' || !user.organizationId ||
      user.organizationId === config.pilot ||
      user.organizationId === process.env.CONFERENCE_DEMO_ORGANIZATION_ID ||
      process.env.SHARED_DEMO_BINDING?.startsWith(user.organizationId + ':')) return null
  return { id: Number(user.id), organizationId: user.organizationId }
}

export async function canManageTenant(user: Actor) {
  const actor = tenantActor(user)
  if (!actor) return false
  try {
    const live = await prisma.user.findFirst({
      where: {
        ...actor, sessionVersion: Number(user?.sessionVersion), role: 'admin', restrictedAccess: false,
        organization: { status: 'active', slug: { not: 'legalhub-public-demo-v1' } },
      },
      select: { id: true },
    })
    return !!live && await tenantEligible(actor) === true
  } catch {
    // An unavailable private store must not prevent use of other CRM settings.
    return false
  }
}

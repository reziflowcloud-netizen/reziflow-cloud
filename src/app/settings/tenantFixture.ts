import { headers } from 'next/headers'
import { isMcpDemo } from '@/lib/mcp/demoPolicy'
import { prisma } from '@/lib/prisma'

// null preserves the installed CRM policy. A configured rehearsal must never
// fall back to the older organization-wide switch when eligibility fails.
export async function tenantFixture(user: Record<string, unknown>): Promise<boolean | null> {
  const raw = process.env.MCP_TENANT_FIXTURE
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL || raw === undefined) return null
  if (process.env.MCP_HOSTED_PROFILE_MODE || process.env.MCP_ISOLATED_PILOT_MODE ||
      isMcpDemo(user) || user.role !== 'admin' || user.restrictedAccess === true ||
      !Number.isSafeInteger(user.id) || !Number.isInteger(user.sessionVersion) ||
      typeof user.organizationId !== 'string' || !user.organizationId) return false
  try {
    const host = (await headers()).get('host') || ''
    const db = /^postgresql:\/\/synthetic:synthetic-ci-only@127\.0\.0\.1:([1-9]\d{3,4})\/current_fixture$/.exec(process.env.DATABASE_URL || '')
    if (!/^127\.0\.0\.1:[1-9]\d{3,4}$/.test(host) ||
        !db || +db[1] < 1025 || +db[1] === 5432 || +db[1] > 65535) return false
    const pins = JSON.parse(raw)
    if (!Array.isArray(pins) || pins.length > 20 ||
        pins.filter(p => p.organizationId === user.organizationId).length !== 1 ||
        !pins.some(p => p.id === user.id && p.organizationId === user.organizationId &&
          /^qa-[a-f0-9-]{36}$/.test(p.reference))) return false
    const current = await prisma.user.findFirst({
      where: {
        id: Number(user.id), organizationId: user.organizationId,
        sessionVersion: Number(user.sessionVersion), role: 'admin', restrictedAccess: false,
        organization: { status: 'active', slug: { startsWith: 'tenant-sandbox-' } },
      },
      select: { id: true },
    })
    return Boolean(current)
  } catch {
    return false
  }
}

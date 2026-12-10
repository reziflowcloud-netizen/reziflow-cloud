import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getOrganizationId, getUser } from '@/lib/auth'

type OrganizationSettings = {
  mosAutoRemindersEnabled: boolean
  mosEmailFieldEnabled: boolean
  tutorialVideosEnabled: boolean
  quickStartEnabled: boolean
}

function canManageSettings(user: any) {
  return user?.role === 'admin' || user?.role === 'owner'
}

function toObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function normalizeSettings(value: unknown): OrganizationSettings {
  const raw = toObject(value)
  return {
    mosAutoRemindersEnabled: raw.mosAutoRemindersEnabled !== false,
    mosEmailFieldEnabled: raw.mosEmailFieldEnabled === true,
    tutorialVideosEnabled: raw.tutorialVideosEnabled === true,
    quickStartEnabled: raw.quickStartEnabled !== false,
  }
}

export async function GET() {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const organizationId = getOrganizationId(user)
  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { settings: true },
  })

  return NextResponse.json({
    settings: normalizeSettings(organization?.settings),
    canManage: canManageSettings(user),
  })
}

export async function PATCH(req: NextRequest) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canManageSettings(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const organizationId = getOrganizationId(user)
  const body = await req.json().catch(() => ({}))
  const incoming = toObject(body?.settings)

  const patch: Partial<OrganizationSettings> = {}
  const normalized = normalizeSettings(incoming)
  for (const key of Object.keys(normalized) as (keyof OrganizationSettings)[]) {
    if (Object.prototype.hasOwnProperty.call(incoming, key)) patch[key] = normalized[key]
  }

  // Merge against the current row, not a snapshot that could predate a catalog edit.
  const [organization] = await prisma.$queryRaw<{ settings: unknown }[]>`
    UPDATE "Organization"
    SET settings = (CASE WHEN jsonb_typeof(settings) = 'object' THEN settings ELSE '{}'::jsonb END)
      || ${JSON.stringify(patch)}::jsonb,
      "updatedAt" = CURRENT_TIMESTAMP
    WHERE id = ${organizationId}
    RETURNING settings
  `
  if (!organization) return NextResponse.json({ error: 'Organization not found' }, { status: 404 })

  return NextResponse.json({ settings: normalizeSettings(organization.settings) })
}

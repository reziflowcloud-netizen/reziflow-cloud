import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import { getUser, getOrganizationId } from '@/lib/auth'
import { isSessionVersionCurrent } from '@/lib/authToken'
import { BodyLimitError, readBoundedBody } from '@/lib/boundedBody'
import { isConferenceDemoSession } from '@/lib/conferenceDemo'
import { conflictsWithMosName, effectiveMosCatalog, MOS_CATALOG_KEY, MOS_CUSTOM_MAX, mosNames, mosObject, readMosCatalog,
  SYSTEM_MOS_CATALOG, type MosCatalogSettings } from '@/lib/mosCatalog'
import { isSystemAdmin } from '@/lib/organizationProvisioning'
import { prisma } from '@/lib/prisma'
import { isOrganizationAdmin } from '@/lib/security'

const noCache = { 'Cache-Control': 'private, no-store' }
const reply = (value: unknown, status = 200) => NextResponse.json(value, { status, headers: noCache })
class CatalogError extends Error {
  constructor(readonly code: string, readonly status: number) { super(code) }
}

async function target(request: NextRequest, management: boolean) {
  const session = await getUser()
  if (!session) throw new CatalogError('unauthorized', 401)
  const ownId = getOrganizationId(session)
  const explicit = request.nextUrl.searchParams.get('organizationId')
  if (explicit !== null && !/^[a-zA-Z0-9_-]{1,100}$/.test(explicit)) throw new CatalogError('invalid_target', 400)
  if (!management) return { id: ownId, ownId, session }
  if (isConferenceDemoSession(session)) throw new CatalogError('forbidden', 403)
  return { id: explicit ?? ownId, ownId, session }
}

async function assertManager(db: Prisma.TransactionClient, scope: Awaited<ReturnType<typeof target>>, write: boolean) {
  const userId = Number(scope.session.id)
  if (!Number.isSafeInteger(userId) || userId < 1 || userId > 2_147_483_647) throw new CatalogError('unauthorized', 401)
  const [actor] = await db.$queryRaw<{ email: string; role: string; sessionVersion: number }[]>(Prisma.sql`
    SELECT email, role, "sessionVersion" FROM "User" WHERE id = ${userId} AND "organizationId" = ${scope.ownId}
    ${write ? Prisma.sql`FOR SHARE` : Prisma.empty}
  `)
  if (!actor || !isSessionVersionCurrent(scope.session, actor.sessionVersion)) throw new CatalogError('unauthorized', 401)
  if (!(scope.id === scope.ownId ? isOrganizationAdmin(actor) || isSystemAdmin(actor) : isSystemAdmin(actor))) {
    throw new CatalogError('forbidden', 403)
  }
}

function legacyOptions(db: Pick<Prisma.TransactionClient, 'caseOption'>, organizationId: string) {
  return db.caseOption.findMany({
    where: { organizationId, OR: [{ type: 'mosDocument' }, { type: { startsWith: 'mosDocument:' } }] },
    select: { id: true, type: true, value: true, order: true },
  })
}

function errorResponse(error: unknown) {
  if (error instanceof CatalogError) return reply({ error: error.code }, error.status)
  console.error('MOS catalog request failed')
  return reply({ error: 'catalog_failed' }, 500)
}

export async function GET(request: NextRequest) {
  const manage = request.nextUrl.searchParams.get('manage') === '1'
  try {
    if (!manage && request.nextUrl.searchParams.has('organizationId')) throw new CatalogError('invalid_target', 400)
    const scope = await target(request, manage)
    if (manage) await assertManager(prisma, scope, false)
    const [organization, legacy] = await Promise.all([
      prisma.organization.findUnique({ where: { id: scope.id }, select: { name: true, settings: true } }),
      legacyOptions(prisma, scope.id),
    ])
    if (!organization) throw new CatalogError('not_found', 404)
    const catalog = readMosCatalog(organization.settings)
    return reply({ entries: effectiveMosCatalog(catalog, legacy), revision: catalog.revision,
      ...(manage ? { organizationId: scope.id, organizationName: organization.name } : {}) })
  } catch (error) { return errorResponse(error) }
}

export async function PATCH(request: NextRequest) {
  try {
    const scope = await target(request, true)
    let body: Record<string, unknown>
    try {
      const data = await readBoundedBody(request.body, 16 * 1024, request.headers.get('content-length'))
      body = mosObject(JSON.parse(new TextDecoder().decode(data)))
    } catch (error) { throw new CatalogError('invalid_catalog', error instanceof BodyLimitError ? 413 : 400) }
    if (typeof body.revision !== 'number' || !Number.isSafeInteger(body.revision) || body.revision < 0) {
      throw new CatalogError('invalid_catalog', 400)
    }

    return await prisma.$transaction(async tx => {
      await assertManager(tx, scope, true)
      const [organization] = await tx.$queryRaw<{ name: string; settings: unknown }[]>`
        SELECT name, settings FROM "Organization" WHERE id = ${scope.id} FOR UPDATE
      `
      if (!organization) throw new CatalogError('not_found', 404)
      const catalog = readMosCatalog(organization.settings)
      if (catalog.revision !== body.revision) throw new CatalogError('catalog_conflict', 409)
      const legacy = await legacyOptions(tx, scope.id)
      const entries = effectiveMosCatalog(catalog, legacy)
      const item = typeof body.id === 'string' ? entries.find(row => row.id === body.id) : undefined
      const next: MosCatalogSettings = { ...catalog, revision: catalog.revision + 1 }
      if (body.action === 'restore') {
        next.order = [...SYSTEM_MOS_CATALOG.map(row => row.id), ...entries.filter(row => row.kind !== 'system').map(row => row.id)]
        next.overrides = Object.fromEntries(Object.entries(catalog.overrides).filter(([id]) => !SYSTEM_MOS_CATALOG.some(row => row.id === id)))
      } else if (body.action === 'add') {
        const names = mosNames(body.names)
        if (!names || catalog.custom.length >= MOS_CUSTOM_MAX) throw new CatalogError('invalid_catalog', 400)
        const value = names.pl.replace(/\s+/g, ' ')
        if (conflictsWithMosName(entries, names)) {
          throw new CatalogError('duplicate_document', 409)
        }
        next.custom = [...catalog.custom, { id: 'custom:' + randomUUID(), value, names, hidden: false, kind: 'custom' }]
      } else if (item && body.action === 'edit') {
        const names = mosNames(body.names)
        if (!names || typeof body.hidden !== 'boolean') throw new CatalogError('invalid_catalog', 400)
        const same = names.ru === item.names.ru && names.uk === item.names.uk && names.pl === item.names.pl
        if (!same && conflictsWithMosName(entries, names, item.id)) throw new CatalogError('duplicate_document', 409)
        const hidden = body.hidden
        if (item.kind === 'custom') next.custom = catalog.custom.map(row => row.id === item.id ? { ...row, names, hidden } : row)
        else next.overrides = { ...catalog.overrides, [item.id]: { names, hidden } }
      } else if (item && body.action === 'move' && (body.direction === -1 || body.direction === 1)) {
        const ids = entries.map(row => row.id)
        const index = ids.indexOf(item.id), destination = index + body.direction
        if (destination < 0 || destination >= ids.length) throw new CatalogError('invalid_catalog', 400)
        ;[ids[index], ids[destination]] = [ids[destination], ids[index]]
        if (ids.length > 1000) throw new CatalogError('invalid_catalog', 400)
        next.order = ids
      } else throw new CatalogError('invalid_catalog', 400)

      // Only replace the catalog JSON key; never overwrite unrelated settings.
      await tx.$executeRaw`
        UPDATE "Organization" SET settings = jsonb_set(
          CASE WHEN jsonb_typeof(settings) = 'object' THEN settings ELSE '{}'::jsonb END,
          ARRAY[${MOS_CATALOG_KEY}]::text[], ${JSON.stringify(next)}::jsonb, true
        ), "updatedAt" = CURRENT_TIMESTAMP
        WHERE id = ${scope.id}
      `
      return reply({ entries: effectiveMosCatalog(next, legacy), revision: next.revision,
        organizationId: scope.id, organizationName: organization.name })
    })
  } catch (error) { return errorResponse(error) }
}

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getOrganizationId, getUser } from '@/lib/auth'
import { caseWhereForScope, getDataAccessScope } from '@/lib/apiScope'
import { withCaseChecklist } from '@/lib/checklistApi'
import { ChecklistError, checklistDate, documentNameKey } from '@/lib/documentChecklistPolicy'
import { updateChecklistReadiness } from '@/lib/documentChecklist'
import { effectiveMosCatalog, legacyMosChoices, readMosCatalog } from '@/lib/mosCatalog'
import { Prisma } from '@prisma/client'

const MAX_BATCH_SIZE = 100

function parseTaskDescription(description?: string | null) {
  try {
    return JSON.parse(description || '{}')
  } catch {
    return {}
  }
}

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const organizationId = getOrganizationId(user)
  const scope = await getDataAccessScope(user, organizationId)
  const body = await request.json().catch(() => ({}))
  const submittedAt = String(body.submittedAt || '')
  const today = new Date().toISOString().slice(0, 10)

  if (!/^\d{4}-\d{2}-\d{2}$/.test(submittedAt) || Number.isNaN(new Date(`${submittedAt}T00:00:00.000Z`).getTime())) {
    return NextResponse.json({ error: 'Invalid submission date' }, { status: 400 })
  }
  if (submittedAt > today) {
    return NextResponse.json({ error: 'Submission date cannot be in the future' }, { status: 400 })
  }

  const requestedNames: unknown[] = Array.isArray(body.names) ? body.names : []
  const names = Array.from(new Set<string>(
    requestedNames
      .map(value => String(value || '').trim())
      .filter(Boolean)
  ))

  if (names.length === 0 || names.length > MAX_BATCH_SIZE) {
    return NextResponse.json({ error: 'Select between 1 and 100 documents' }, { status: 400 })
  }

  const caseRecord = await prisma.case.findFirst({
    where: caseWhereForScope(scope, organizationId, { id: params.id }),
    include: { client: { select: { firstName: true, lastName: true } } },
  })
  if (!caseRecord) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  // Compatibility endpoint for old clients: migrated Cases mutate the same items.
  if (caseRecord.checklistInitializedAt) return withCaseChecklist(params.id, true, async (db, record) => {
    const date = checklistDate(submittedAt)
    const items = await db.caseChecklistItem.findMany({ where: { caseId: record.id, active: true, forMos: true, name: { in: names } } })
    if (items.length !== names.length) throw new ChecklistError('Documents not configured for this case')
    const pending = items.filter(item => item.status !== 'SUBMITTED_TO_MOS')
    for (const item of pending) await db.caseChecklistItem.update({ where: { id: item.id }, data: { status: 'SUBMITTED_TO_MOS', receivedAt: item.receivedAt || date, mosSubmittedAt: date, version: { increment: 1 } } })
    if (pending.length) await updateChecklistReadiness(db, record.id)
    return { created: pending.length, skipped: items.length - pending.length }
  })

  const result = await prisma.$transaction(async tx => {
    const [organization] = await tx.$queryRaw<{ settings: unknown }[]>`
      SELECT settings FROM "Organization" WHERE id = ${organizationId} FOR SHARE
    `
    const owner = scope.restricted ? Prisma.sql`AND "assignedToId" = ${scope.userId}` : Prisma.empty
    const [locked] = await tx.$queryRaw<{ serviceId: number | null; checklistInitializedAt: Date | null }[]>(Prisma.sql`
      SELECT "serviceId", "checklistInitializedAt" FROM "Case"
      WHERE id = ${caseRecord.id} AND "organizationId" = ${organizationId} ${owner} FOR UPDATE
    `)
    if (!locked) return { status: 404, error: 'Not found' }
    if (locked.checklistInitializedAt) return { status: 409, error: 'Reload case documents' }
    const options = await tx.caseOption.findMany({
      where: { organizationId, OR: [{ type: 'mosDocument' }, { type: { startsWith: 'mosDocument:' } }] },
      select: { id: true, type: true, value: true, order: true },
    })
    const entries = effectiveMosCatalog(readMosCatalog(organization?.settings), options)
    const allowed = new Map(legacyMosChoices(entries, options, locked.serviceId).map(row => [documentNameKey(row.value), row.value]))
    const requested = Array.from(new Set(names.map(documentNameKey)))
    if (requested.some(name => !allowed.has(name))) return { status: 400, error: 'One or more documents are not configured for this case' }
    const tasks = await tx.task.findMany({
      where: { organizationId, title: { startsWith: 'MOS:' }, description: { contains: `"caseId":"${caseRecord.id}"` } },
      select: { title: true, status: true, description: true },
    })
    const submitted = new Set(tasks.filter(task => {
      const meta = parseTaskDescription(task.description)
      return meta.mosDocument?.caseId === caseRecord.id && (task.status === 'done' || meta.mosDocument?.sentAt)
    }).map(task => documentNameKey(task.title.replace(/^MOS:\s*/, ''))))
    const namesToCreate = requested.filter(key => !submitted.has(key)).map(key => allowed.get(key)!)
    const clientName = `${caseRecord.client.firstName || ''} ${caseRecord.client.lastName || ''}`.trim()
    const reminderNote = String(body.reminderNote || '').trim().slice(0, 500)

    if (namesToCreate.length) await tx.task.createMany({
      data: namesToCreate.map(name => ({
        organizationId,
        title: `MOS: ${name}`,
        description: JSON.stringify({
          reminderAt: `${submittedAt}T09:00`,
          reminderNote,
          mosDocument: {
            caseId: caseRecord.id,
            caseNumber: caseRecord.caseNumber,
            sentAt: submittedAt,
          },
        }),
        priority: 'Нормально',
        status: 'done',
        dueDate: new Date(`${submittedAt}T00:00:00.000Z`),
        clientName: clientName || null,
        assignedToId: scope.restricted && scope.userId ? scope.userId : null,
      })),
    })
    return { status: 200, created: namesToCreate.length, skipped: requested.length - namesToCreate.length }
  })
  const { status, ...payload } = result
  return NextResponse.json(payload, { status })
}

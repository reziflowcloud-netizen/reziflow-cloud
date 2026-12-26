import {syncDocumentActualization, actualizationTasks} from '@/lib/documentActualization'
import {actualizationSummary} from '@/lib/documentActualizationPolicy'
// src/app/api/cases/[id]/route.ts
import type { Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getOrganizationId, getUser } from '@/lib/auth'
import { deleteCloudinaryDocumentResources } from '@/lib/cloudinary'
import { deleteDropboxFile, getDropboxSettings } from '@/lib/dropbox'
import { caseWhereForScope, getDataAccessScope } from '@/lib/apiScope'
import { resolveUserIdForEmployee } from '@/lib/employeeSync'
import { shouldRetirePersonalAppearTask } from '@/lib/caseImportantDateTasks'
import { serializeDocumentForBrowser } from '@/lib/documentSecurity'
import { syncCaseDateReminders } from '@/lib/caseDateReminders'
import { caseCommentsForDetail, caseCommentView } from '@/lib/caseCommentView'

function taskBelongsToCase(
  task: { title: string | null; description: string | null },
  caseId: string,
  caseNumber: string | null
) {
  let meta: any = {}

  try {
    meta = JSON.parse(task.description || '{}')
  } catch {
    meta = {}
  }

  const refs = [
    meta.paymentPlan,
    meta.mosDocument,
    meta.autoReminder,
    meta.customCaseReminder,
    meta.quickCaseTask,
    meta.fingerprintsAppointment,
    meta.predictedDecision,
    meta.predictedDecisionDocuments,
    meta.caseImportantDate,
          meta.documentActualization,
  ]

  if (refs.some((ref: any) => ref?.caseId === caseId)) return true

  if (!caseNumber) return false
  return String(task.title || '').includes(caseNumber) || String(task.description || '').includes(caseNumber)
}

function isOrganizationAdmin(user: any) {
  return user?.role === 'admin' || user?.role === 'owner'
}

function isArchiveStatus(status?: string | null) {
  const value = String(status || '').trim().toLowerCase()
  return value.includes('архив') || value.includes('archive') || value.includes('archiw') || status === 'Архив'
}

function clientNameFromCase(caseRecord: any) {
  return `${caseRecord?.client?.firstName || ''} ${caseRecord?.client?.lastName || ''}`.trim()
}

async function syncCaseImportantDateTask(args: {
  organizationId: string
  caseRecord: any
  kind: string
  title: string
  date?: string | Date | null
  time?: string | null
  location?: string | null
}, db: Prisma.TransactionClient = prisma) {
  const existing = await db.task.findFirst({
    where: {
      organizationId: args.organizationId,
      AND: [
        { description: { contains: `"caseId":"${args.caseRecord.id}"` } },
        { description: { contains: `"kind":"${args.kind}"` } },
      ],
    },
  })
  const meta = existing ? (() => {
    try { return JSON.parse(existing.description || '{}') } catch { return {} }
  })() : {}

  if (!args.date) {
    if (existing) await db.task.delete({ where: { id: existing.id } })
    return
  }

  const dueDate = new Date(args.date)
  if (Number.isNaN(dueDate.getTime())) return
  const dateOnly = dueDate.toISOString().slice(0, 10)
  const reminderTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(args.time || '')) ? args.time : '09:00'
  const caseLabel = args.caseRecord.caseNumber || 'без номера'
  const reminderDetails = [
    `${args.title} по делу ${caseLabel}`,
    args.time ? `Время: ${args.time}` : '',
    args.location ? `Место: ${args.location}` : '',
  ].filter(Boolean).join(' · ')
  const data = {
    organizationId: args.organizationId,
    title: args.title,
    priority: existing?.priority || 'Нормально',
    dueDate,
    clientName: clientNameFromCase(args.caseRecord) || null,
    assignedToId: args.caseRecord.assignedToId || null,
    status: existing?.status || 'todo',
    description: JSON.stringify({
      reminderAt: `${dateOnly}T${reminderTime}`,
      reminderNote: reminderDetails,
      caseImportantDate: {
        caseId: args.caseRecord.id,
        caseNumber: args.caseRecord.caseNumber || null,
        kind: args.kind,
        location: args.location || null,
      },
    }),
  }

  if (existing) await db.task.update({ where: { id: existing.id }, data })
  else await db.task.create({ data })
}

async function syncFixedImportantDateTasks(organizationId: string, caseRecord: any, db: Prisma.TransactionClient = prisma) {
  await syncCaseImportantDateTask({
    organizationId,
    caseRecord,
    kind: 'filingDate',
    title: 'Дата подачи',
    date: null,
  }, db)
  const personalAppearDate = shouldRetirePersonalAppearTask(
    caseRecord.personalAppearDate,
    caseRecord.statusHistory || []
  )
    ? null
    : caseRecord.personalAppearDate
  await syncCaseImportantDateTask({
    organizationId,
    caseRecord,
    kind: 'personalAppearDate',
    title: caseRecord.personalAppearTime ? `Личная явка — ${caseRecord.personalAppearTime}` : 'Личная явка',
    date: personalAppearDate,
    time: caseRecord.personalAppearTime,
    location: caseRecord.personalAppearLocation,
  }, db)
  await syncCaseImportantDateTask({
    organizationId,
    caseRecord,
    kind: 'cardPickupDate',
    title: caseRecord.cardPickupTime ? `Отбор карты — ${caseRecord.cardPickupTime}` : 'Отбор карты',
    date: caseRecord.cardPickupDate,
    time: caseRecord.cardPickupTime,
    location: caseRecord.cardPickupLocation,
  }, db)
  await syncCaseImportantDateTask({
    organizationId,
    caseRecord,
    kind: 'legalStayDeadline',
    title: 'Срок легального пребывания',
    date: caseRecord.legalStayDeadline,
  }, db)
  await syncCaseImportantDateTask({
    organizationId,
    caseRecord,
    kind: 'workContractEndDate',
    title: 'Дата окончания договора',
    date: caseRecord.workContractEndDate,
  }, db)
}

export async function GET(_: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const organizationId = getOrganizationId(user)
  const scope = await getDataAccessScope(user, organizationId)
  const commentActor = scope.userId ? await prisma.user.findFirst({
    where: { id: scope.userId, organizationId }, select: { id: true, role: true },
  }) : null
  try {
    const c = await prisma.$transaction(async tx => {
    const record = await tx.case.findFirst({
      where: caseWhereForScope(scope, organizationId, { id: params.id }),
      include: {
        client: true, service: true,
        assignedTo: { select: { id: true, name: true, email: true } },
        payments: { orderBy: { date: 'desc' } },
        comments: caseCommentsForDetail,
        statusHistory: { orderBy: { changedAt: 'desc' } },
        customDates: { orderBy: { date: 'asc' } },
        docUpdates: { orderBy: { date: 'desc' } },
        caseDocuments: { orderBy: { createdAt: 'desc' } },
        employee: true,
      }
    })
    if (!record) return null
    const fields = await tx.customField.findMany({ where: { active: true, section: { organizationId, scope: 'case', active: true } }, select: { id: true, values: { where: { organizationId, recordType: 'case', recordId: params.id }, select: { value: true }, take: 1 } } })
    return { ...record, documentActualization: actualizationSummary(record, await actualizationTasks(tx,organizationId,params.id)), customFieldValues: Object.fromEntries(fields.map(field => [field.id, field.values[0]?.value || ''])) }
    }, { isolationLevel: 'RepeatableRead' })
    if (!c) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json({
      ...c,
      comments: c.comments.map(comment => caseCommentView(comment, commentActor)),
      caseDocuments: Array.isArray(c.caseDocuments) ? c.caseDocuments.map(serializeDocumentForBrowser) : [],
    })
  } catch (e: any) {
    const c = await prisma.case.findFirst({
      where: caseWhereForScope(scope, organizationId, { id: params.id }),
      include: {
        client: true, service: true,
        assignedTo: { select: { id: true, name: true, email: true } },
        payments: { orderBy: { date: 'desc' } },
        comments: caseCommentsForDetail,
        statusHistory: { orderBy: { changedAt: 'desc' } },
      }
    })
    if (!c) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json({ ...c, comments: c.comments.map(comment => caseCommentView(comment, commentActor)),
      customDates: [], docUpdates: [], caseDocuments: [] })
  }
}

export async function PATCH(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const organizationId = getOrganizationId(user)
  const scope = await getDataAccessScope(user, organizationId)

  try {
    const body = await request.json()
    const existing = await prisma.case.findFirst({
      where: caseWhereForScope(scope, organizationId, { id: params.id }),
      select: { updatedAt: true, status: true },
    })
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    // Базовые поля — всегда существуют
    const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key)
    const nullableText = (key: string) => String(body[key] || '').trim() || null
    const nullableDate = (key: string) => body[key] ? new Date(body[key]) : null

    const baseData: any = {}
    if (has('caseNumber')) baseData.caseNumber = nullableText('caseNumber')
    if (has('status')) baseData.status = body.status
    if (has('stayPurpose')) baseData.stayPurpose = body.stayPurpose || null
    if (has('stayType')) baseData.stayType = body.stayType || null
    if (has('contractType')) baseData.contractType = body.contractType || null
    if (has('contractDate')) baseData.contractDate = nullableDate('contractDate')
    if (has('contractNumber')) baseData.contractNumber = body.contractNumber || null
    if (has('contractSigned')) baseData.contractSigned = body.contractSigned ?? false
    if (has('totalValue')) baseData.totalValue = parseFloat(body.totalValue) || 0
    if (has('mosNumber')) baseData.mosNumber = body.mosNumber || null
    if (has('mosSentAt')) baseData.mosSentAt = nullableDate('mosSentAt')
    if (has('mosSentByPost')) baseData.mosSentByPost = body.mosSentByPost ?? false
    if (has('decisionReceived')) {
      if (typeof body.decisionReceived !== 'boolean') return NextResponse.json({ error: 'Invalid decision received value' }, { status: 400 })
      baseData.decisionReceived = body.decisionReceived
    }
    if (has('predictedDecisionDate')) baseData.predictedDecisionDate = nullableDate('predictedDecisionDate')
    if (has('fingerprintsDate')) baseData.fingerprintsDate = nullableDate('fingerprintsDate')
    if (has('cabinetLogin')) baseData.cabinetLogin = body.cabinetLogin || null
    if (has('cabinetPassword')) baseData.cabinetPassword = body.cabinetPassword || null
    if (has('mosEmail')) baseData.mosEmail = nullableText('mosEmail')
    if (has('filingDate')) baseData.filingDate = nullableDate('filingDate')
    if (has('personalAppearDate')) baseData.personalAppearDate = nullableDate('personalAppearDate')
    if (has('personalAppearTime')) {
      const personalAppearTime = nullableText('personalAppearTime')
      if (personalAppearTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(personalAppearTime)) {
        return NextResponse.json({ error: 'Invalid personal appearance time' }, { status: 400 })
      }
      baseData.personalAppearTime = personalAppearTime
    }
    if (has('personalAppearLocation')) baseData.personalAppearLocation = nullableText('personalAppearLocation')
    if (has('personalAppearanceNote')) baseData.personalAppearanceNote = nullableText('personalAppearanceNote')
    if (has('cardPickupDate')) baseData.cardPickupDate = nullableDate('cardPickupDate')
    if (has('cardPickupTime')) {
      const cardPickupTime = nullableText('cardPickupTime')
      if (cardPickupTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(cardPickupTime)) {
        return NextResponse.json({ error: 'Invalid card pickup time' }, { status: 400 })
      }
      baseData.cardPickupTime = cardPickupTime
    }
    if (has('cardPickupLocation')) baseData.cardPickupLocation = nullableText('cardPickupLocation')
    if (has('legalStayDeadline')) baseData.legalStayDeadline = nullableDate('legalStayDeadline')
    if (has('notes')) baseData.notes = body.notes || null
    if (has('serviceId')) baseData.serviceId = body.serviceId ? parseInt(body.serviceId) : null

    // Дополнительные поля (появились после миграции 20260105)
    const employeeId = has('employeeId') && body.employeeId ? parseInt(body.employeeId) : null
    if (scope.restricted && scope.userId) {
      baseData.assignedToId = scope.userId
    } else if (has('employeeId')) {
      baseData.assignedToId = employeeId
        ? await resolveUserIdForEmployee(organizationId, employeeId)
        : null
    }

    const caseDetailsData: any = {}
    if (has('trustee')) caseDetailsData.trustee = body.trustee || null
    if (has('employeeId')) caseDetailsData.employeeId = employeeId
    if (has('workContractType')) caseDetailsData.workContractType = body.workContractType || null
    if (has('workContractNumber')) caseDetailsData.workContractNumber = body.workContractNumber || null
    if (has('workContractDate')) caseDetailsData.workContractDate = nullableDate('workContractDate')
    if (has('workContractSigned')) caseDetailsData.workContractSigned = body.workContractSigned ?? false
    if (has('staySubPurpose')) caseDetailsData.staySubPurpose = body.staySubPurpose || null
    if (has('workContractEndDate')) caseDetailsData.workContractEndDate = nullableDate('workContractEndDate')

    // Temporary rollout bridge for already-open manual-save bundles. New clients
    // identify the versioned protocol and must never silently enter this path.
    const legacy = !has('expectedUpdatedAt')
    if (legacy && (request.headers?.get('x-legalhub-case-write') === 'versioned' || process.env.CASE_LEGACY_PATCH_COMPAT === 'false')) {
      return NextResponse.json({ error: 'Reload this case before saving (version required)' }, { status: 428 })
    }
    if (!legacy && typeof body.expectedUpdatedAt !== 'string') return NextResponse.json({ error: 'Invalid version' }, { status: 400 })
    const expected = legacy ? existing.updatedAt : new Date(body.expectedUpdatedAt)
    if (Number.isNaN(expected.getTime())) return NextResponse.json({ error: 'Invalid version' }, { status: 400 })
    if (expected.getTime() !== existing.updatedAt.getTime()) return NextResponse.json({ error: 'CASE_CONFLICT' }, { status: 409 })
    if (baseData.serviceId && !(await prisma.service.findFirst({ where: { id: baseData.serviceId, organizationId } }))) {
      return NextResponse.json({ error: 'Invalid service' }, { status: 400 })
    }
    if (employeeId && !(await prisma.employee.findFirst({ where: { id: employeeId, organizationId } }))) {
      return NextResponse.json({ error: 'Invalid employee' }, { status: 400 })
    }
    const customValues = body.customFieldValues
    if (customValues !== undefined && (!customValues || typeof customValues !== 'object' || Array.isArray(customValues))) return NextResponse.json({ error: 'Invalid custom values' }, { status: 400 })
    const keys = Object.keys(customValues || {})
    const fieldIds = keys.map(Number)
    if (fieldIds.some((id,i) => !Number.isInteger(id) || id <= 0 || id > 2147483647 || String(id) !== keys[i])) return NextResponse.json({ error: 'Invalid custom field' }, { status: 400 })
    const updated = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${organizationId} FOR SHARE`
      // Legacy clients have no loaded version: retain manual last-writer behavior,
      // but serialize against CAS writers and always advance the latest version.
      const locked = await tx.$queryRaw<Array<{ updatedAt: Date; status: string; predictedDecisionDate: Date | null; decisionReceived: boolean }>>`
        SELECT "updatedAt", "status", "predictedDecisionDate", "decisionReceived" FROM "Case"
        WHERE "id" = ${params.id} AND "organizationId" = ${organizationId}
        FOR UPDATE
      `
      if (legacy && !locked?.length) throw Object.assign(new Error('CASE_CONFLICT'), { status: 409 })
      const priorControl = locked[0]
      const writeVersion = legacy ? locked?.[0]?.updatedAt || expected : expected
      const previousStatus = locked?.[0]?.status ?? existing.status
      const claimed = await tx.case.updateMany({
        where: { AND: [caseWhereForScope(scope, organizationId, { id: params.id }), { updatedAt: writeVersion }] },
        data: { ...baseData, ...caseDetailsData, updatedAt: new Date(Math.max(Date.now(), writeVersion.getTime() + 1)) },
      })
      if (claimed.count !== 1) throw Object.assign(new Error('CASE_CONFLICT'), { status: 409 })
      if (fieldIds.length) {
        // Bind the entire payload once. Keep the claim, validation, upsert and
        // reminder work in one transaction. A missing/foreign field or conflicting
        // foreign value reduces the affected count and rolls back the full PATCH.
        const entries = fieldIds.map(fieldId => ({ fieldId, value: String(customValues[fieldId] ?? '') }))
        const saved = await tx.$executeRaw`
          INSERT INTO "CustomFieldValue" ("organizationId","fieldId","recordType","recordId","value","updatedAt")
          SELECT ${organizationId}, f.id, 'case', ${params.id}, item.value, CURRENT_TIMESTAMP
          FROM jsonb_to_recordset(${JSON.stringify(entries)}::jsonb) AS item("fieldId" integer, value text)
          JOIN "CustomField" f ON f.id = item."fieldId" AND f.active
          JOIN "CustomSection" s ON s.id = f."sectionId" AND s.active AND s.scope = 'case' AND s."organizationId" = ${organizationId}
          ON CONFLICT ("fieldId","recordType","recordId") DO UPDATE
          SET value = EXCLUDED.value, "updatedAt" = EXCLUDED."updatedAt"
          WHERE "CustomFieldValue"."organizationId" = EXCLUDED."organizationId"
        `
        if (saved !== entries.length) throw Object.assign(new Error('Invalid custom field'), { status: 400 })
      }

      // История статусов
      if (body.status && previousStatus !== body.status) {
        await tx.statusHistory.create({
          data: {
            caseId: params.id,
            fromStatus: previousStatus,
            toStatus: body.status,
            changedBy: (user as any).name || 'User'
          }
        })
      }

      const calendarFields = ['status', 'employeeId', 'caseNumber', 'filingDate', 'personalAppearDate', 'personalAppearTime', 'personalAppearLocation', 'cardPickupDate', 'cardPickupTime', 'cardPickupLocation', 'legalStayDeadline', 'workContractEndDate']
      const calendar = calendarFields.some(has)
      const reminders = calendar || ['mosSentAt', 'fingerprintsDate', 'predictedDecisionDate'].some(has)
      const caseForCalendar = await tx.case.findFirst({
        where: caseWhereForScope(scope, organizationId, { id: params.id }),
        include: {
          client: reminders && { select: { firstName: true, lastName: true, organizationId: true } },
          statusHistory: calendar && {
            where: { fromStatus: { not: null } },
            select: { fromStatus: true, changedAt: true },
          },
        },
      })
      if (!caseForCalendar) throw Object.assign(new Error('CASE_CONFLICT'), { status: 409 })
      const { client, statusHistory, ...updated } = caseForCalendar
      if (client && client.organizationId !== organizationId) throw Object.assign(new Error('Invalid client'), { status: 400 })
      if (calendar) await syncFixedImportantDateTasks(organizationId, caseForCalendar, tx)
      await syncCaseDateReminders(tx, organizationId, caseForCalendar, body)
      const relevant = !!priorControl && ((has('predictedDecisionDate') && priorControl.predictedDecisionDate?.getTime() !== updated.predictedDecisionDate?.getTime()) || (has('decisionReceived') && priorControl.decisionReceived !== updated.decisionReceived))
      await syncDocumentActualization(tx,updated,relevant,body.reminderLanguage)
      return {...updated, documentActualization: actualizationSummary({...updated,docUpdates:await tx.docUpdate.findMany({where:{caseId:params.id}})},await actualizationTasks(tx,organizationId,params.id))}
    })

    if (legacy) {
      console.warn(JSON.stringify({ event: 'case_patch_legacy_manual', deprecated: true, organizationId, caseId: params.id, userId: Number(user.id), fieldCount: Object.keys(body).length }))
    }
    return NextResponse.json(updated, legacy ? { headers: { 'X-LegalHub-Case-Compatibility': 'legacy-manual-temporary', 'Deprecation': '@1791417600' } } : undefined)
  } catch (e: any) {
    if (e.status === 409) return NextResponse.json({ error: 'CASE_CONFLICT' }, { status: 409 })
    if (e.status === 400) return NextResponse.json({ error: e.message }, { status: 400 })
    console.error('PATCH case error:', e)
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}

export async function DELETE(_: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const organizationId = getOrganizationId(user)
  if (!isOrganizationAdmin(user)) {
    return NextResponse.json({ error: 'Only organization admin can delete cases' }, { status: 403 })
  }

  const existing = await prisma.case.findFirst({
    where: { id: params.id, organizationId },
    select: { id: true, caseNumber: true, status: true },
  })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (!isArchiveStatus(existing.status)) {
    return NextResponse.json({ error: 'Case must be archived before deletion' }, { status: 409 })
  }

  const documents = await (prisma as any).caseDocument.findMany({
    where: { caseId: params.id },
    select: {
      publicId: true,
      fileType: true,
      storageProvider: true,
      storageId: true,
      storagePath: true,
      dropboxStorageId: true,
      dropboxPath: true,
      case: { select: { organization: { select: { settings: true } } } },
    },
  })

  const tasks = await prisma.task.findMany({
    where: { organizationId },
    select: { id: true, title: true, description: true },
  })
  const taskIds = tasks
    .filter(task => taskBelongsToCase(task, existing.id, existing.caseNumber))
    .map(task => task.id)

  const deletedCloudinaryFiles = await deleteCloudinaryDocumentResources(documents)

  for (const doc of documents as any[]) {
    const dropboxPathOrId = doc.dropboxStorageId || doc.dropboxPath || doc.storageId || doc.storagePath || (doc.storageProvider === 'dropbox' ? doc.publicId : null)
    if (!dropboxPathOrId) continue
    const dropbox = getDropboxSettings(doc.case?.organization?.settings)
    if (!dropbox.accessToken) continue
    try { await deleteDropboxFile(dropbox.accessToken, dropboxPathOrId) } catch (error) {
      console.error('Dropbox delete error:', error instanceof Error ? error.name : 'UnknownError')
    }
  }

  await prisma.$transaction([
    prisma.task.deleteMany({ where: { id: { in: taskIds } } }),
    prisma.case.delete({ where: { id: params.id } }),
  ])

  return NextResponse.json({ success: true, deletedTasks: taskIds.length, deletedCloudinaryFiles })
}

import { currentMetaUser, metaUnreadCounts } from '@/lib/metaMessages'
import { dispatchAssignmentPush } from '@/lib/assignmentDelivery'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getOrganizationId, getUser } from '@/lib/auth'
import { normalizeLeadBody } from '@/lib/leads'
import { normalizePhones, phonesWithLegacy, primaryPhone } from '@/lib/phones'
import { getDataAccessScope, leadWhereForScope, taskWhereForScope } from '@/lib/apiScope'
import { assertBillingLimit, billingLimitResponsePayload, isBillingLimitError } from '@/lib/billing'
import { EntityWriteError } from '@/lib/entityWrite'
import { resolveManualLeadAssignment } from '@/lib/manualLeadAssignment'
import { notifyAssignment } from '@/lib/notifications'
import { applyEmployeeStaffScope, applyUserStaffScope, resolveStaffScope, StaffScopeError } from '@/lib/staffScope'

export const dynamic = 'force-dynamic'

function parseTaskMeta(description?: string | null) {
  try {
    return JSON.parse(description || '{}')
  } catch {
    return {}
  }
}

function leadName(lead: any) {
  return lead.fullName || `${lead.firstName || ''} ${lead.lastName || ''}`.trim() || lead.phone || 'Лид'
}

function latestDate(...values: unknown[]) {
  let latest: Date | null = null
  for (const value of values) {
    if (!value) continue
    const date = value instanceof Date ? value : new Date(String(value))
    if (Number.isNaN(date.getTime())) continue
    if (!latest || date.getTime() > latest.getTime()) latest = date
  }
  return latest
}

async function createNextContactTask(lead: any, organizationId: string, assignedToId?: number | null) {
  if (!lead.nextContactAt) return
  const note = lead.nextContactNote || 'Следующий контакт'
  await prisma.task.create({
    data: {
      organizationId,
      title: `Следующий контакт: ${leadName(lead)}`,
      description: JSON.stringify({
        reminderAt: new Date(lead.nextContactAt).toISOString(),
        reminderNote: note,
        leadReminder: {
          leadId: lead.id,
          kind: 'nextContact',
          note,
        },
      }),
      priority: 'Нормально',
      dueDate: new Date(lead.nextContactAt),
      clientName: leadName(lead),
      assignedToId: assignedToId || lead.assignedToId || null,
    },
  })
}

export async function GET(request: NextRequest) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const organizationId = getOrganizationId(user)
  const scope = await getDataAccessScope(user, organizationId)
  let staffScope
  try {
    staffScope = await resolveStaffScope(request.nextUrl.searchParams.get('staffScope'), user, organizationId, scope)
  } catch (error) {
    if (error instanceof StaffScopeError) return NextResponse.json({ error: error.message }, { status: error.status })
    throw error
  }
  const status = request.nextUrl.searchParams.get('status') || ''
  const source = request.nextUrl.searchParams.get('source') || ''
  const listView = request.nextUrl.searchParams.get('view') === 'list'

  const where: any = applyEmployeeStaffScope(leadWhereForScope(scope, organizationId), staffScope)
  if (status) where.status = status
  if (source) where.source = source

  const leads = await (prisma as any).lead.findMany({
    where,
    ...(listView
      ? {
          select: {
            id: true,
            assignedToId: true,
            employeeId: true,
            convertedClientId: true,
            status: true,
            source: true,
            firstName: true,
            lastName: true,
            fullName: true,
            phone: true,
            email: true,
            instagram: true,
            facebook: true,
            city: true,
            voivodeship: true,
            country: true,
            language: true,
            serviceInterest: true,
            budget: true,
            urgency: true,
            statusReason: true,
            statusReasonComment: true,
            notes: true,
            deadlineAt: true,
            lastContactAt: true,
            lastContactNote: true,
            nextContactAt: true,
            nextContactNote: true,
            createdAt: true,
            updatedAt: true,
            assignedTo: { select: { id: true, name: true } },
            employee: { select: { id: true, name: true } },
          },
        }
      : {
          include: {
            assignedTo: { select: { id: true, name: true } },
            employee: { select: { id: true, name: true } },
            phones: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
          },
        }),
    orderBy: { updatedAt: 'desc' },
  })

  const current = await currentMetaUser(user)
  const unread = current ? await metaUnreadCounts(current, leads.map((lead: any) => lead.id)) : new Map<string, number>()
  const leadIdList = leads.map((lead: any) => lead.id)
  const leadIds = new Set(leadIdList)
  const latestMessages = leadIdList.length
    ? await (prisma as any).leadMessage.groupBy({
        by: ['leadId'],
        where: { organizationId, leadId: { in: leadIdList } },
        _max: { sentAt: true },
      })
    : []
  const lastMessageByLead = new Map(latestMessages.map((item: any) => [item.leadId, item._max?.sentAt || null]))
  const tasks = await prisma.task.findMany({
    where: applyUserStaffScope(taskWhereForScope(scope, organizationId, {
      status: { not: 'done' },
      description: { contains: '"leadId":"' },
    }), staffScope),
    select: { id: true, title: true, description: true, dueDate: true, assignedTo: { select: { id: true, name: true } } },
    orderBy: { dueDate: 'asc' },
  })

  const remindersByLead: Record<string, any[]> = {}
  for (const task of tasks) {
    const meta = parseTaskMeta(task.description)
    const leadId = meta.leadReminder?.leadId
    if (!leadId || !leadIds.has(leadId)) continue
    if (meta.leadReminder?.kind === 'nextContact') continue
    remindersByLead[leadId] = [
      ...(remindersByLead[leadId] || []),
      {
        ...task,
        reminderKind: meta.leadReminder?.kind || 'manual',
        reminderNote: meta.reminderNote || meta.leadReminder?.note || task.title,
        reminderAt: meta.reminderAt || task.dueDate,
      },
    ]
  }

  return NextResponse.json(leads.map((lead: any) => {
    const lastMessageAt = lastMessageByLead.get(lead.id) || null
    return {
      ...lead,
      metaUnreadCount: unread.get(lead.id) || 0,
      phones: phonesWithLegacy(lead),
      leadReminders: remindersByLead[lead.id] || [],
      lastMessageAt,
      lastInteractionAt: latestDate(lead.lastContactAt, lastMessageAt),
    }
  }))
}

export async function POST(request: NextRequest) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const organizationId = getOrganizationId(user)
  const scope = await getDataAccessScope(user, organizationId)
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
  }
  // Assignment inputs are resolved from the raw body by the shared write validator.
  const data = normalizeLeadBody({ ...body, assignedToId: null, employeeId: null })
  if (!body.status) {
    const defaultStatus = await (prisma as any).leadStatus.findFirst({
      where: { organizationId },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
      select: { name: true },
    })
    data.status = defaultStatus?.name || data.status
  }
  const phones = normalizePhones(body.phones, data.phone)
  data.phone = primaryPhone(phones, data.phone)
  if (!data.fullName && !data.phone && !data.email && !data.instagram && !data.facebook) {
    return NextResponse.json({ error: 'Укажите имя, телефон, email или профиль соцсети' }, { status: 400 })
  }

  try {
    const { lead, assignmentIds } = await prisma.$transaction(async tx => {
      const assignment = await resolveManualLeadAssignment(tx, organizationId, scope, body)
      await assertBillingLimit(organizationId, 'leads', 1, tx)
      const lead = await tx.lead.create({
        data: {
          organizationId,
          ...data,
          ...assignment,
          phones: phones.length ? { create: phones.map(phone => ({ organizationId, ...phone })) } : undefined,
        },
        include: {
          assignedTo: { select: { id: true, name: true } },
          employee: { select: { id: true, name: true } },
          phones: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
        },
      })
      const assignmentIds = await notifyAssignment(tx, 'lead', lead)
      return { lead, assignmentIds }
    })
    await createNextContactTask(lead, organizationId, scope.restricted && scope.userId ? scope.userId : Number(user.id))
    if (assignmentIds.length) await dispatchAssignmentPush(organizationId, [lead.id])
    return NextResponse.json(lead)
  } catch (error) {
    if (error instanceof EntityWriteError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    if (isBillingLimitError(error)) {
      return NextResponse.json(billingLimitResponsePayload(error), { status: 402 })
    }
    throw error
  }
}

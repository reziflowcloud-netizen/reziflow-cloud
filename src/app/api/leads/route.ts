import { currentMetaUser, metaUnreadCounts } from '@/lib/metaMessages'
import { dispatchAssignmentPush } from '@/lib/assignmentDelivery'
import { NextRequest, NextResponse } from 'next/server'
import { readLeadSelection } from '@/lib/leadFilterSelection'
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
import { latestLeadContactAt } from '@/lib/leadListFilters'
import { latestLeadMessages } from '@/lib/leadListContacts'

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
  const status = readLeadSelection(request.nextUrl.searchParams, 'status')
  const source = readLeadSelection(request.nextUrl.searchParams, 'source')
  const listView = request.nextUrl.searchParams.get('view') === 'list'

  const where: any = applyEmployeeStaffScope(leadWhereForScope(scope, organizationId), staffScope)
  if (status.length) where.status = { in: status }
  if (source.length) where.source = { in: source }

  // Scope first. Only the message queries require the selected Lead IDs.
  const [leads, current, tasks] = await Promise.all([
    (prisma as any).lead.findMany({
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
    }),
    currentMetaUser(user),
    prisma.task.findMany({
      where: applyUserStaffScope(taskWhereForScope(scope, organizationId, {
        status: { not: 'done' },
        description: { contains: '"leadId":"' },
      }), staffScope),
      select: { id: true, title: true, description: true, dueDate: true, assignedTo: { select: { id: true, name: true } } },
      orderBy: { dueDate: 'asc' },
    }),
  ])
  const leadIdList: string[] = leads.map((lead: any) => lead.id)
  const leadIds = new Set(leadIdList)
  const [unread, lastMessageByLead] = await Promise.all([
    current ? metaUnreadCounts(current, leadIdList) : new Map<string, number>(),
    latestLeadMessages(organizationId, leadIdList),
  ])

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
      lastInteractionAt: latestLeadContactAt({ lastContactAt: lead.lastContactAt, lastMessageAt }),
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

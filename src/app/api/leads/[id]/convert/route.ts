import { Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { createCaseWithChecklist } from '@/lib/documentChecklist'
import { ChecklistError } from '@/lib/documentChecklistPolicy'
import { EntityWriteError } from '@/lib/entityWrite'
import { assertLeadAssigneeInOrganization } from '@/lib/manualLeadAssignment'
import { getOrganizationId, getUser } from '@/lib/auth'
import { leadDisplayName } from '@/lib/leads'
import { normalizePhones, primaryPhone } from '@/lib/phones'
import { getDataAccessScope, leadWhereForScope } from '@/lib/apiScope'
import { assertBillingLimit, billingLimitResponsePayload, isBillableActiveCaseStatus, isBillingLimitError } from '@/lib/billing'

export const dynamic = 'force-dynamic'

function splitName(lead: any) {
  if (lead.firstName || lead.lastName) {
    return {
      firstName: lead.firstName || lead.fullName || 'Лид',
      lastName: lead.lastName || '',
    }
  }
  const parts = String(lead.fullName || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return { firstName: 'Лид', lastName: '' }
  if (parts.length === 1) return { firstName: parts[0], lastName: '' }
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] }
}

async function convertedStatusName(tx: Prisma.TransactionClient, organizationId: string) {
  const statuses = await tx.leadStatus.findMany({
    where: { organizationId },
    orderBy: [{ order: 'asc' }, { id: 'asc' }],
  })
  return statuses.find((item: any) => {
    const name = String(item.name || '').toLowerCase()
    return name.includes('клиент') || name.includes('\u043a\u043b\u0456\u0454\u043d\u0442') || name.includes('client') || name.includes('klient')
  })?.name || 'Переведён в клиента'
}

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const organizationId = getOrganizationId(user)
  const scope = await getDataAccessScope(user, organizationId)
  const body = await request.json().catch(() => ({}))

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 })
  }
  const where = leadWhereForScope(scope, organizationId, { id: params.id })
  const caseStatus = body.caseStatus || 'Новый'

  try {
    const result = await prisma.$transaction(async tx => {
      // Take the same Lead row lock as manual edits, without locking rows outside this scope.
      const ownerScope = scope.restricted ? Prisma.sql`AND "assignedToId" = ${scope.userId}` : Prisma.empty
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Lead"
        WHERE id = ${params.id} AND "organizationId" = ${organizationId} ${ownerScope}
        FOR UPDATE
      `
      if (!locked.length) throw new EntityWriteError(404, 'Not found')
      const lead = await tx.lead.findFirst({
        where,
        include: { phones: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] } },
      })
      if (!lead) throw new EntityWriteError(404, 'Not found')
      if (lead.convertedClientId) return { conflict: true, clientId: lead.convertedClientId } as const

      const clientAssignedToId = scope.restricted ? scope.userId : lead.assignedToId
      await assertLeadAssigneeInOrganization(tx, organizationId, clientAssignedToId)
      await assertBillingLimit(organizationId, 'clients', 1, tx)
      if (body.createCase && isBillableActiveCaseStatus(caseStatus)) {
        await assertBillingLimit(organizationId, 'cases', 1, tx)
      }

      const fallbackName = splitName(lead)
      const name = {
        firstName: String(body.firstName || '').trim() || fallbackName.firstName,
        lastName: String(body.lastName || '').trim() || fallbackName.lastName,
      }
      const convertedStatus = await convertedStatusName(tx, organizationId)
      const leadPhones = normalizePhones(
        body.phone ? [{ phone: body.phone, isPrimary: true }, ...lead.phones] : lead.phones,
        body.phone || lead.phone,
      )
      const clientPrimaryPhone = body.phone || primaryPhone(leadPhones, lead.phone)

      const client = await tx.client.create({
        data: {
          organizationId,
          assignedToId: clientAssignedToId,
          firstName: name.firstName,
          lastName: name.lastName,
          phone: clientPrimaryPhone || null,
          email: body.email || lead.email || null,
          city: body.city || lead.city || null,
          citizenship: body.country || lead.country || null,
          phones: leadPhones.length ? {
            create: leadPhones.map(phone => ({
              organizationId,
              ...phone,
              isPrimary: phone.phone === clientPrimaryPhone,
            })),
          } : undefined,
        },
      })

      const createdCase = body.createCase ? await createCaseWithChecklist(tx, {
        organizationId,
        clientId: client.id,
        status: caseStatus,
        totalValue: parseFloat(body.totalValue) || 0,
        assignedToId: scope.restricted ? scope.userId : body.assignedToId ? parseInt(body.assignedToId) : lead.assignedToId,
        employeeId: lead.employeeId,
        serviceId: body.serviceId ? parseInt(body.serviceId) : null,
        notes: body.caseNotes || `Создано при переводе лида: ${leadDisplayName(lead)}`,
      }) : null
      if (createdCase) {
        await tx.statusHistory.create({
          data: { caseId: createdCase.id, toStatus: createdCase.status, changedBy: String(user.name || 'System') },
        })
      }

      await tx.lead.update({
        where: { id: lead.id },
        data: {
          status: convertedStatus,
          convertedClientId: client.id,
          convertedAt: new Date(),
          updatedAt: new Date(Math.max(Date.now(), lead.updatedAt.getTime() + 1)),
          notes: [lead.notes, `Переведён в клиента: ${leadDisplayName(lead)}`].filter(Boolean).join('\n'),
        },
      })

      await tx.leadContactHistory.create({
        data: {
          organizationId,
          leadId: lead.id,
          authorId: Number(user.id),
          contactAt: new Date(),
          note: `Лид переведён в клиента: ${name.firstName} ${name.lastName}`.trim(),
          nextContactNote: createdCase ? `Создано дело ${createdCase.caseNumber || createdCase.id}` : null,
        },
      })

      if (lead.status !== convertedStatus) {
        await tx.leadContactHistory.create({
          data: {
            organizationId,
            leadId: lead.id,
            authorId: Number(user.id),
            contactAt: new Date(),
            note: `Статус изменен: ${lead.status || '—'} -> ${convertedStatus}`,
          },
        })
      }
      return { conflict: false, clientId: client.id, caseId: createdCase?.id || null } as const
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15_000 })
    if (result.conflict) {
      return NextResponse.json({ error: 'Лид уже переведён в клиента', clientId: result.clientId }, { status: 409 })
    }
    return NextResponse.json({ clientId: result.clientId, caseId: result.caseId })
  } catch (error) {
    if (error instanceof EntityWriteError || error instanceof ChecklistError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    if (isBillingLimitError(error)) return NextResponse.json(billingLimitResponsePayload(error), { status: 402 })
    throw error
  }
}

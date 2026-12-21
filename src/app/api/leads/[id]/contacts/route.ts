import { NextRequest, NextResponse } from 'next/server'
import { parseWarsawDateTime } from '@/lib/warsawDateTime'
import { prisma } from '@/lib/prisma'
import { getOrganizationId, getUser } from '@/lib/auth'
import { findScopedLead, getDataAccessScope } from '@/lib/apiScope'

export const dynamic = 'force-dynamic'

function leadName(lead: any) {
  return lead.fullName || `${lead.firstName || ''} ${lead.lastName || ''}`.trim() || lead.phone || 'Лид'
}

function formatContactNoteEntry(contactAt: Date, note: string) {
  const date = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Warsaw',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(contactAt)
  return `${date} - ${note}`
}

function prependContactNote(previous: string | null | undefined, contactAt: Date, note: string) {
  return [formatContactNoteEntry(contactAt, note), String(previous || '').trim()].filter(Boolean).join('\n')
}

async function syncNextContactTask(tx: any, lead: any, organizationId: string, assignedToId?: number | null) {
  const existingTask = await tx.task.findFirst({
    where: {
      organizationId,
      description: { contains: `"leadId":"${lead.id}","kind":"nextContact"` },
    },
  })

  if (!lead.nextContactAt) {
    if (existingTask) {
      await tx.task.update({ where: { id: existingTask.id }, data: { status: 'done' } })
    }
    return
  }

  const note = lead.nextContactNote || 'Следующий контакт'
  const meta = {
    reminderAt: new Date(lead.nextContactAt).toISOString(),
    reminderNote: note,
    leadReminder: {
      leadId: lead.id,
      kind: 'nextContact',
      note,
    },
  }
  const data = {
    organizationId,
    title: `Следующий контакт: ${leadName(lead)}`,
    description: JSON.stringify(meta),
    priority: 'Нормально',
    status: 'todo',
    dueDate: new Date(lead.nextContactAt),
    clientName: leadName(lead),
    assignedToId: assignedToId || lead.assignedToId || null,
  }

  if (existingTask) {
    await tx.task.update({ where: { id: existingTask.id }, data })
  } else {
    await tx.task.create({ data })
  }
}

export async function GET(_: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const organizationId = getOrganizationId(user)

  const lead = await findScopedLead(params.id, organizationId, { id: true })
  if (!lead) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const contacts = await (prisma as any).leadContactHistory.findMany({
    where: { leadId: params.id, organizationId },
    include: { author: { select: { id: true, name: true } } },
    orderBy: { contactAt: 'desc' },
  })

  return NextResponse.json(contacts)
}

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const organizationId = getOrganizationId(user)

  const lead = await findScopedLead(params.id, organizationId)
  if (!lead) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const scope = await getDataAccessScope(user, organizationId)

  const body = await request.json()
  const note = String(body.note || '').trim()
  if (!note) return NextResponse.json({ error: 'Запись контакта не может быть пустой' }, { status: 400 })

  const contactAt = body.contactAt ? parseWarsawDateTime(body.contactAt) : new Date()
  const nextContactAt = body.nextContactAt ? parseWarsawDateTime(body.nextContactAt) : null
  if (!Number.isFinite(contactAt.getTime()) || (nextContactAt && !Number.isFinite(nextContactAt.getTime()))) return NextResponse.json({ error: 'Invalid contact date' }, { status: 400 })
  const nextContactNote = body.nextContactNote || null

  const contact = await (prisma as any).$transaction(async (tx: any) => {
    const created = await tx.leadContactHistory.create({
      data: {
        organizationId,
        leadId: params.id,
        authorId: user.id,
        contactAt,
        note,
        nextContactAt,
        nextContactNote,
      },
      include: { author: { select: { id: true, name: true } } },
    })

    const updatedLead = await tx.lead.update({
      where: { id: params.id },
      data: {
        lastContactAt: contactAt,
        lastContactNote: prependContactNote(lead.lastContactNote, contactAt, note),
        nextContactAt,
        nextContactNote,
      },
    })
    await syncNextContactTask(tx, updatedLead, organizationId, scope.restricted && scope.userId ? scope.userId : Number(user.id))

    return created
  })

  return NextResponse.json(contact)
}

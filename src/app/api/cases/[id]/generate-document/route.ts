import { NextRequest, NextResponse } from 'next/server'
import Docxtemplater from 'docxtemplater'
import PizZip from 'pizzip'
import { prisma } from '@/lib/prisma'
import { getOrganizationId, getUser } from '@/lib/auth'
import { buildDocumentTemplateData, getTemplateLabel, safeGeneratedFileName } from '@/lib/documentTemplates'
import { caseWhereForScope, getDataAccessScope } from '@/lib/apiScope'
import { BodyLimitError, readBoundedBody } from '@/lib/boundedBody'
import { buildWordFormData, getWordFormFields } from '@/lib/wordForms'
import { openWordFormTemplate } from '@/lib/wordFormTemplate'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function readPath(scope: any, path: string) {
  return path.split('.').reduce((value, key) => {
    if (value === null || value === undefined) return ''
    return value[key]
  }, scope)
}

function templateParser(tag: string) {
  return {
    get(scope: any) {
      const value = readPath(scope, tag.trim())
      return value === null || value === undefined ? '' : value
    },
  }
}

function parseTaskDescription(description: string | null | undefined) {
  try { return JSON.parse(description || '{}') } catch { return {} }
}

function getTaskPaymentAmount(task: any, meta: any) {
  if (meta.paymentPlan?.amount) return String(meta.paymentPlan.amount).replace(',', '.')
  const match = String(task.title || '').match(/([\d.,]+)\s*z/i)
  return match ? match[1].replace(',', '.') : ''
}

async function loadPlannedPayments(caseRecord: any, organizationId: string) {
  const tasks = await prisma.task.findMany({
    where: { organizationId, status: { not: 'done' } },
    select: { id: true, title: true, description: true, dueDate: true, status: true },
  })
  const caseNumber = String(caseRecord.caseNumber || '')

  return tasks
    .map(task => ({ task, meta: parseTaskDescription(task.description) }))
    .filter(({ task, meta }) => {
      if (meta.paymentPlan?.caseId === caseRecord.id) return true
      return !!caseNumber
        && String(task.title || '').startsWith('Получить платеж')
        && String(meta.reminderNote || '').includes(caseNumber)
    })
    .map(({ task, meta }) => ({
      amount: getTaskPaymentAmount(task, meta),
      dueDate: task.dueDate || meta.reminderAt || null,
      note: meta.reminderNote || '',
      index: meta.paymentPlan?.index || 0,
    }))
    .filter(payment => payment.amount)
    .sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')) || Number(a.index) - Number(b.index))
}

async function generate(request: NextRequest, { params }: { params: { id: string } }) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const organizationId = getOrganizationId(user)
  const scope = await getDataAccessScope(user, organizationId)
  const rawId = request.nextUrl.searchParams.get('templateId')
  const templateId = rawId === null ? 0 : Number(rawId)
  if (rawId !== null && (!Number.isInteger(templateId) || templateId < 1 || templateId > 2_147_483_647)) {
    return NextResponse.json({ error: 'Invalid template id' }, { status: 400 })
  }
  const type = request.nextUrl.searchParams.get('type') || ''

  const caseRecord = await (prisma as any).case.findFirst({
    where: caseWhereForScope(scope, organizationId, { id: params.id }),
    include: {
      client: true,
      service: true,
      organization: true,
    },
  })
  if (!caseRecord) return NextResponse.json({ error: 'Case not found' }, { status: 404 })

  const where: any = templateId
    ? { id: templateId, organizationId }
    : { organizationId, type }
  const template = await (prisma as any).documentTemplate.findFirst({ where })
  if (!template) return NextResponse.json({ error: 'Template not found' }, { status: 404 })
  const wordForm = Boolean(getWordFormFields(template.type))
  if (wordForm && request.method !== 'POST') return NextResponse.json({ error: 'word_form_input_required' }, { status: 422 })
  if (!wordForm && request.method !== 'GET') return NextResponse.json({ error: 'Unsupported generation mode' }, { status: 405 })
  let form: Record<string, string> | null = null
  if (wordForm) {
    try {
      const bytes = await readBoundedBody(request.body, 16 * 1024, request.headers.get('content-length'))
      form = buildWordFormData(template.type, JSON.parse(new TextDecoder().decode(bytes)))
    } catch (error) {
      return NextResponse.json({ error: 'invalid_word_form' }, { status: error instanceof BodyLimitError ? 413 : 400 })
    }
    if (!form) return NextResponse.json({ error: 'invalid_word_form' }, { status: 422 })
  }

  try {
    const doc = wordForm ? openWordFormTemplate(template.type, Buffer.from(template.content)) : new Docxtemplater(new PizZip(Buffer.from(template.content)), {
      paragraphLoop: true,
      linebreaks: true,
      delimiters: { start: '{{', end: '}}' },
      parser: templateParser,
      nullGetter: () => '',
    } as any)

    doc.render(wordForm ? { form } : buildDocumentTemplateData(caseRecord, await loadPlannedPayments(caseRecord, organizationId)))
    const generated = doc.getZip().generate({
      type: 'nodebuffer',
      compression: 'DEFLATE',
    })

    const fileName = safeGeneratedFileName([
      getTemplateLabel(template.type),
      caseRecord.caseNumber || '',
      caseRecord.client?.lastName || '',
      caseRecord.client?.firstName || '',
    ]) + '.docx'

    const body = new Uint8Array(generated).buffer as ArrayBuffer
    return new NextResponse(body, {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      },
    })
  } catch (error: any) {
    if (wordForm) return NextResponse.json({ error: 'invalid_word_form_template' }, { status: 422 })
    console.error('Document generation error:', error)
    const message = error?.properties?.errors?.[0]?.properties?.explanation || error?.message || 'Could not generate document'
    return NextResponse.json({ error: message }, { status: 422 })
  }
}

export const GET = generate
export const POST = generate

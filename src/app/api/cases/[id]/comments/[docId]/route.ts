import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getOrganizationId, getUser } from '@/lib/auth'
import { findScopedCase } from '@/lib/apiScope'
import { queueDocumentCleanup, queuedDocumentCleanup } from '@/lib/documentCleanup'
import { caseChildWhere } from '@/lib/nestedResourceScope'
import { editCaseComment } from '@/lib/caseCommentWrite'
import { caseCommentErrorResponse, readCaseCommentBody } from '@/lib/caseCommentRequest'

export async function PATCH(
  request: NextRequest,
  props: { params: Promise<{ id: string; docId: string }> }
) {
  const params = await props.params;
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  try {
    const { text, version } = await readCaseCommentBody(request)
    if (version === undefined) return NextResponse.json({ error: 'version_required' }, { status: 428 })
    if (typeof version !== 'number' || !Number.isInteger(version) || version < 0 || version >= 2_147_483_647) {
      return NextResponse.json({ error: 'invalid_version' }, { status: 400 })
    }
    const result = await editCaseComment({
      session: user, organizationId: getOrganizationId(user), caseId: params.id,
    }, params.docId, text, version)
    if (result.conflict) return NextResponse.json({ error: 'conflict', comment: result.comment }, { status: 409 })
    return NextResponse.json(result.comment)
  } catch (error) {
    return caseCommentErrorResponse(error)
  }
}

export async function DELETE(_: NextRequest, props: { params: Promise<{ id: string; docId: string }> }) {
  const params = await props.params;
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const organizationId = getOrganizationId(user)
  const scopedCase = await findScopedCase(params.id, organizationId, { id: true })
  if (!scopedCase) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Case" WHERE id=${params.id} AND "organizationId"=${organizationId} FOR UPDATE`
      const parent = await tx.case.findFirst({ where: { id: params.id, organizationId }, select: { organization: { select: { settings: true } } } })
      if (!parent) return null
      const doc = await tx.caseDocument.findFirst({ where: caseChildWhere(params.id, parseInt(params.docId)) })
      if (!doc) return null
      const jobs = await queueDocumentCleanup(tx, organizationId, [doc], parent.organization?.settings, 'client')
      await tx.caseDocument.delete({ where: { id: doc.id } })
      return jobs
    }, { timeout: 30000, maxWait: 1000 })
    if (!result) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json({ ok: true, fileCleanup: queuedDocumentCleanup(result) })
  } catch { return NextResponse.json({ error: 'Document delete failed' }, { status: 500 }) }
}

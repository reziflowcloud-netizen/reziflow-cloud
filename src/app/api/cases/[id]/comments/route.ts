import { NextRequest, NextResponse } from 'next/server'
import { getOrganizationId, getUser } from '@/lib/auth'
import { createCaseComment } from '@/lib/caseCommentWrite'
import { caseCommentErrorResponse, readCaseCommentBody } from '@/lib/caseCommentRequest'

export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { text } = await readCaseCommentBody(req)
    return NextResponse.json(await createCaseComment({
      session: user, organizationId: getOrganizationId(user), caseId: params.id,
    }, text))
  } catch (error) {
    return caseCommentErrorResponse(error)
  }
}

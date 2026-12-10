import { NextResponse } from 'next/server'
import { BodyLimitError, readBoundedBody } from '@/lib/boundedBody'
import { CASE_COMMENT_MAX_LENGTH } from '@/lib/caseCommentView'
import { CaseCommentError } from '@/lib/caseCommentWrite'

export async function readCaseCommentBody(request: Request) {
  try {
    // JSON escaping can use up to six bytes per UTF-16 code unit.
    const raw = await readBoundedBody(request.body, 64 * 1024, request.headers.get('content-length'))
    const body = JSON.parse(new TextDecoder().decode(raw))
    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.text !== 'string') {
      throw new CaseCommentError(400, 'invalid_comment')
    }
    const text = body.text.trim()
    if (!text || text.length > CASE_COMMENT_MAX_LENGTH || text.includes('\u0000')) {
      throw new CaseCommentError(400, 'invalid_comment')
    }
    return { text, version: body.version as unknown }
  } catch (error) {
    if (error instanceof CaseCommentError) throw error
    if (error instanceof BodyLimitError) throw new CaseCommentError(413, 'body_too_large')
    throw new CaseCommentError(400, 'invalid_comment')
  }
}

export function caseCommentErrorResponse(error: unknown) {
  if (error instanceof CaseCommentError) return NextResponse.json({ error: error.code }, { status: error.status })
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined
  if (code === 'P2034') return NextResponse.json({ error: 'conflict' }, { status: 409 })
  console.error('Case comment write failed', { code: typeof code === 'string' ? code : 'unknown' })
  return NextResponse.json({ error: 'comment_save_failed' }, { status: 500 })
}

import type { Prisma } from '@prisma/client'
import { isOrganizationAdmin } from '@/lib/security'

export const CASE_COMMENT_MAX_LENGTH = 10_000

export const caseCommentSelect = {
  id: true, text: true, author: true, createdAt: true,
  authorship: { select: { authorId: true } },
  revisions: {
    orderBy: { version: 'desc' },
    take: 1,
    select: { version: true, editedAt: true, editorName: true },
  },
} satisfies Prisma.CommentSelect

export const caseCommentsForDetail = {
  orderBy: { createdAt: 'desc' },
  select: caseCommentSelect,
} satisfies Prisma.Case$commentsArgs

type CommentWithLatest = Prisma.CommentGetPayload<{ select: typeof caseCommentSelect }>
export type CommentActor = { id: number; role: string }

export function canEditCaseComment(actor: CommentActor | null, authorId: number | null) {
  return actor !== null && (actor.id === authorId || isOrganizationAdmin(actor))
}

export function caseCommentView(comment: CommentWithLatest, actor: CommentActor | null) {
  const edit = comment.revisions[0]
  return {
    id: comment.id,
    text: comment.text,
    author: comment.author,
    createdAt: comment.createdAt,
    version: edit?.version ?? 0,
    editedAt: edit?.editedAt ?? null,
    editedBy: edit?.editorName ?? null,
    canEdit: canEditCaseComment(actor, comment.authorship?.authorId ?? null),
  }
}

import { Prisma } from '@prisma/client'
import { isSessionVersionCurrent } from '@/lib/authToken'
import { caseChildWhere } from '@/lib/nestedResourceScope'
import { isOrganizationAdmin } from '@/lib/security'
import { prisma } from '@/lib/prisma'
import { canEditCaseComment, caseCommentSelect, caseCommentView } from '@/lib/caseCommentView'

export class CaseCommentError extends Error {
  constructor(public readonly status: number, public readonly code: string) { super(code) }
}

type Session = Record<string, unknown>
type Actor = { id: number; name: string; role: string; restrictedAccess: boolean; sessionVersion: number }
type Scope = { session: Session; organizationId: string; caseId: string }

async function commentTransaction<T>(scope: Scope, run: (tx: Prisma.TransactionClient, actor: Actor) => Promise<T>) {
  const { session, organizationId, caseId } = scope
  const userId = Number(session.id)
  if (!Number.isInteger(userId) || userId < 1 || userId > 2_147_483_647) throw new CaseCommentError(401, 'unauthorized')
  return prisma.$transaction(async tx => {
    const [actor] = await tx.$queryRaw<Actor[]>`
      SELECT id, name, role, "restrictedAccess", "sessionVersion" FROM "User"
      WHERE id = ${userId} AND "organizationId" = ${organizationId} FOR SHARE
    `
    if (!actor || !isSessionVersionCurrent(session, actor.sessionVersion)) throw new CaseCommentError(401, 'unauthorized')
    const owner = !isOrganizationAdmin(actor) && actor.restrictedAccess
      ? Prisma.sql`AND "assignedToId" = ${actor.id}` : Prisma.empty
    const parent = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT id FROM "Case" WHERE id = ${caseId} AND "organizationId" = ${organizationId} ${owner} FOR SHARE
    `)
    if (!parent.length) throw new CaseCommentError(404, 'not_found')
    return run(tx, actor)
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted })
}

export function createCaseComment(scope: Scope, text: string) {
  return commentTransaction(scope, async (tx, actor) => caseCommentView(await tx.comment.create({
    data: { caseId: scope.caseId, text, author: actor.name || 'User', authorship: { create: { authorId: actor.id } } },
    select: caseCommentSelect,
  }), actor))
}

export function editCaseComment(scope: Scope, commentId: string, text: string, version: number) {
  return commentTransaction(scope, async (tx, actor) => {
    const where = caseChildWhere(scope.caseId, commentId)
    // Keep the text, version and latest revision on the same committed row,
    // including the record we return on a conflict.
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Comment" WHERE id = ${commentId} AND "caseId" = ${scope.caseId} FOR UPDATE
    `
    if (!locked.length) throw new CaseCommentError(404, 'not_found')
    const current = await tx.comment.findFirst({ where, select: caseCommentSelect })
    if (!current) throw new CaseCommentError(404, 'not_found')
    if (!canEditCaseComment(actor, current.authorship?.authorId ?? null)) throw new CaseCommentError(403, 'forbidden')
    if (version !== (current.revisions[0]?.version ?? 0)) return { conflict: true, comment: caseCommentView(current, actor) }
    if (current.text === text) return { conflict: false, comment: caseCommentView(current, actor) }

    // The second editor reads the winner's version after waiting on the lock.
    // Only a successful update writes one revision in this transaction.
    const updated = await tx.comment.updateMany({ where, data: { text } })
    if (updated.count !== 1) {
      throw new CaseCommentError(409, 'conflict')
    }
    await tx.commentRevision.create({
      data: { commentId, version: version + 1, previousText: current.text, editedAt: new Date(),
        editorId: actor.id, editorName: actor.name || 'User' },
    })
    const latest = await tx.comment.findFirstOrThrow({ where, select: caseCommentSelect })
    return { conflict: false, comment: caseCommentView(latest, actor) }
  })
}

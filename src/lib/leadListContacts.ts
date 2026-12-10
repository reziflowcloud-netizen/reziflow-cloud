import { prisma } from '@/lib/prisma'

export async function latestLeadMessages(organizationId: string, leadIds: string[]) {
  const result = new Map<string, Date | null>()
  for (let offset = 0; offset < leadIds.length; offset += 10_000) {
    const messages = await prisma.leadMessage.groupBy({
      by: ['leadId'],
      where: { organizationId, leadId: { in: leadIds.slice(offset, offset + 10_000) } },
      _max: { sentAt: true },
    })
    for (const message of messages) result.set(message.leadId, message._max.sentAt)
  }
  return result
}

import { isConferenceDemoSession } from '../conferenceDemo.ts'
import { isSharedDemo } from '../sharedDemo.ts'

// MCP never admits a shared/demo principal, including grants issued before the
// server-only binding changed. Ordinary CRM demo access keeps its existing policy.
export function isMcpDemo(user: unknown): boolean {
  if (!user || typeof user !== 'object') return false
  const actor = user as Record<string, unknown>
  return isConferenceDemoSession(user) || actor.sharedDemo === true ||
    isSharedDemo({ id: actor.id, organizationId: actor.organizationId })
}
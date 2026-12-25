import { isMcpDemo } from './demoPolicy.ts'

// Server-only navigation gate. The bridge independently rechecks live membership,
// the session and grants. Never serialize the signing configuration to the browser.
export function canManageConnections(actor: Record<string, unknown> | null): boolean {
  if (!actor || actor.role !== 'admin' || actor.restrictedAccess === true || isMcpDemo(actor) ||
      !Number.isSafeInteger(actor.id) || Number(actor.id) < 1 ||
      typeof actor.organizationId !== 'string' || !actor.organizationId ||
      process.env.MCP_BRIDGE_ENABLED !== 'true') return false
  try {
    const { currentManagement, config } = JSON.parse(process.env.BRIDGE_CONFIG ?? '')
    return currentManagement === true && config?.enabled === true &&
      config.pilot === 'TestRezidents' && config.pin?.id === actor.id &&
      config.pin.organizationId === actor.organizationId
  } catch {
    return false
  }
}

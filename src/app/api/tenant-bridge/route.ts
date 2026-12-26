import { prisma } from '@/lib/prisma'
import { tenantConfig } from '@/lib/mcp/tenantSettings'
import { tenantConsent, tenantDecision } from '@/lib/mcp/tenantBridge.mjs'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

async function bridge(request: Request) {
  const config = tenantConfig()
  if (!config) return new Response(null, { status: 404 })
  try {
    const url = new URL(request.url)
    const query = url.searchParams
    if (request.method === 'POST' && url.search === '?tenant=1') {
      // Server-to-server. Only the signed decision protocol is accepted here.
      if (request.headers.has('cookie') || request.headers.has('origin')) return new Response(null, { status: 403 })
      return await tenantDecision(request, prisma)
    }
    if (query.size !== 2 || !/^[-_a-zA-Z0-9]{20,128}$/.test(query.get('uid') || '') ||
        !['legalhub-organizations-chatgpt', 'legalhub-organizations-claude'].includes(query.get('client') || '') ||
        (request.method === 'POST' && request.headers.get('origin') !== config.origin)) {
      return new Response(null, { status: 403 })
    }
    return await tenantConsent(request, prisma)
  } catch {
    return new Response(null, { status: 403 })
  }
}

export { bridge as GET, bridge as POST }

import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { tenantActor, tenantConfig } from '@/lib/mcp/tenantSettings'
import { tenantManagement } from '@/lib/mcp/tenantBridge.mjs'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

async function manage(request: Request) {
  const config = tenantConfig()
  if (!config) return new Response(null, { status: 404 })
  try {
    if (new URL(request.url).search || !tenantActor(await getUser()) ||
        (request.method === 'POST' && request.headers.get('origin') !== config.origin)) {
      return new Response(null, { status: 403 })
    }
    // The bridge independently authenticates the cookie, membership, provider
    // and consent before constructing its own signed request to the issuer.
    const response = await tenantManagement(request, prisma)
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  } catch {
    return new Response(null, { status: 503 })
  }
}

export { manage as GET, manage as POST }

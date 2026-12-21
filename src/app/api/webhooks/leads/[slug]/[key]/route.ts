import { NextRequest } from 'next/server'
import { handleLeadWebhookPing, handleLeadWebhookPost } from '@/lib/leadWebhookHandler'

export const dynamic = 'force-dynamic'

export async function GET(
  request: NextRequest,
  props: { params: Promise<{ slug: string, key: string }> }
) {
  const params = await props.params;
  return handleLeadWebhookPing(request, params.slug, params.key)
}

export async function POST(
  request: NextRequest,
  props: { params: Promise<{ slug: string, key: string }> }
) {
  const params = await props.params;
  return handleLeadWebhookPost(request, params.slug, params.key)
}

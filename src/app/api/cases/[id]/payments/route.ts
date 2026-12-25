import type { NextRequest } from 'next/server'
import { writePayment } from '@/lib/paymentWrite'

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  return writePayment(request, await props.params, 'POST')
}

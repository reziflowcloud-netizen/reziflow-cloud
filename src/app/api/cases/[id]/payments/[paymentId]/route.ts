import type { NextRequest } from 'next/server'
import { writePayment } from '@/lib/paymentWrite'

export async function PATCH(request: NextRequest, props: { params: Promise<{ id: string; paymentId: string }> }) {
  return writePayment(request, await props.params, 'PATCH')
}

export async function DELETE(request: NextRequest, props: { params: Promise<{ id: string; paymentId: string }> }) {
  return writePayment(request, await props.params, 'DELETE')
}

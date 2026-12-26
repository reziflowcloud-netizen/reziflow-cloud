import { prisma } from '@/lib/prisma'
import { isolatedLifecycle } from '@/lib/stripeLifecycle'

export async function POST(request:Request) {
  return isolatedLifecycle(prisma,request)
}

// src/lib/prisma.ts
import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: [], // TEST ONLY: never emit engine errors/connection details in rehearsal.
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma

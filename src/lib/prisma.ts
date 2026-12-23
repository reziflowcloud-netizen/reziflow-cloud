// src/lib/prisma.ts
import { PrismaClient } from '@prisma/client'
import {isolatedPilotAuthConfig} from './mcp/isolatedPilotAuth'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}
const isolatedAuth=isolatedPilotAuthConfig()

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    ...(isolatedAuth?{datasourceUrl:isolatedAuth.url}:{}),
    log: ['error'],
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma

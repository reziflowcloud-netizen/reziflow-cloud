import {hostedProcessClients} from './mcp/hostedProfileClients'
import {hostedProfileConfig} from './mcp/hostedProfile.mjs'
// src/lib/prisma.ts
import { PrismaClient } from '@prisma/client'
import {isolatedPilotAuthConfig} from './mcp/isolatedPilotAuth'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}
const hostedAuth=hostedProfileConfig()
const isolatedAuth=hostedAuth?null:isolatedPilotAuthConfig()

export const prisma =
  hostedAuth?hostedProcessClients(hostedAuth).auth:globalForPrisma.prisma ??
  new PrismaClient({
    ...(isolatedAuth?{datasourceUrl:isolatedAuth.url}:{}),
    log: ['error'],
  })

if (!hostedAuth&&process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma

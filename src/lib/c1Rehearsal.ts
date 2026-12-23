// TEST BRANCH ONLY: observes the actual app client, never mounts an endpoint.
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { PrismaClient } from '@prisma/client'
import { Prisma } from '@prisma/client'
import { C1_BASE, C1_CA_PATH, C1_CA_SHA256, c1Connection, c1MetadataSafe } from './c1RehearsalPolicy'

const SQL = `SELECT current_database() AS database, current_user AS role, session_user AS session,
 current_setting('transaction_read_only') AS read_only,
 (SELECT ssl FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid()) AS backend_tls,
 (SELECT json_build_object('super',rolsuper,'createRole',rolcreaterole,'createDb',rolcreatedb,
 'replication',rolreplication,'bypassRls',rolbypassrls,'login',rolcanlogin)
 FROM pg_catalog.pg_roles WHERE rolname=current_user) AS flags`
let sequence = 0
let failed = false
let serial: Promise<void> = Promise.resolve()
const instance = randomUUID()

export async function observeC1Application(prisma: PrismaClient) {
  const run = serial.then(async () => {
    try {
      const { role, target } = c1Connection(process.env)
      if (failed || Prisma.prismaVersion.client !== '5.22.0' ||
          createHash('sha256').update(target).digest('hex') !== process.env.C1_REHEARSAL_TARGET_SHA256 ||
          createHash('sha256').update(readFileSync(C1_CA_PATH)).digest('hex') !== C1_CA_SHA256) throw Error()
      if (sequence >= 3) return
      if (sequence === 2) await prisma.$disconnect()
      const rows = await prisma.$transaction(async tx => {
        await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
        await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3000ms'")
        await tx.$executeRawUnsafe("SET LOCAL lock_timeout='1000ms'")
        return tx.$queryRawUnsafe<any[]>(SQL)
      }, { maxWait: 1000, timeout: 6000 })
      if (rows.length !== 1) throw Error()
      const safe = c1MetadataSafe(rows[0], role)
      const phase = ['cold', 'warm', 'controlled-reconnect'][sequence++]
      // Closed fixed schema only; no role/host/request/session/credential/raw error.
      console.info(JSON.stringify({ event: 'C1_NEXT_APP_RECEIPT', version: 1,
        base: C1_BASE, instance, phase, sequence, caPath: C1_CA_PATH,
        caSha256: C1_CA_SHA256, prismaVersion: Prisma.prismaVersion.client,
        strictFrontendTls: true, actualAppClient: true, ...safe }))
    } catch {
      failed = true
      throw new Error('C1_REHEARSAL_REFUSED')
    }
  })
  serial = run.catch(() => {})
  return run
}

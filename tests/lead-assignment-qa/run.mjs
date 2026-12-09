import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { PrismaClient } from '@prisma/client'

// No DATABASE_URL fallback. Only a new, empty, local test database can be initialized.
function qaUrl() {
  let url
  try { url = new URL(process.env.LEAD_ASSIGNMENT_QA_URL ?? '') } catch { /* do not print the input */ }
  if (!url || url.protocol !== 'postgresql:' || url.hostname !== '127.0.0.1'
      || !url.port || url.port === '5432' || url.pathname !== '/lead_assignment_qa'
      || !url.username || url.search || url.hash) {
    throw new Error('Requires a disposable loopback PostgreSQL database named lead_assignment_qa on a non-default port')
  }
  return url.href
}

const root = fileURLToPath(new URL('../..', import.meta.url))
const url = qaUrl()
const db = new PrismaClient({ datasourceUrl: url })
try {
  const [{ empty }] = await db.$queryRaw`
    SELECT NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_%'
    ) AS empty
  `
  if (!empty) throw new Error('QA database must be empty; provision a fresh disposable database')
} finally {
  await db.$disconnect()
}

// Child processes have no inherited credentials or feature toggles.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(path|systemroot|windir|tmp|temp|tmpdir|localappdata|userprofile|home)$/i.test(key)))
Object.assign(env, { DATABASE_URL: url, LEAD_ASSIGNMENT_QA_URL: url })
const run = args => {
  const result = spawnSync(process.execPath, args, { cwd: root, env, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

// Materialize the existing schema in the disposable DB. No migrate, seed, or reset.
run(['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate'])
run(['--test', 'tests/lead-assignment-qa/postgres.mjs'])

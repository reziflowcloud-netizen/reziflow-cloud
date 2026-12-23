// TEST BRANCH ONLY. Never merge this rehearsal adapter into CRM.
export const C1_BASE = 'e1d5406fa388dfe35dba02bdfa94ad2962baa7b9'
export const C1_CA_PATH = '/var/task/certs/supabase-prod-ca-2021.pem'
// Canonical Git/Linux LF bytes. Windows CRLF PEM bytes have a different file
// hash, with the same approved DER certificate fingerprint.
export const C1_CA_SHA256 = '700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7'
type Environment = Record<string, string | undefined>
const refusal = () => { throw new Error('C1_REHEARSAL_REFUSED') }

export function c1Window(env: Environment, now = Date.now()) {
  const start = Date.parse(env.C1_REHEARSAL_NOT_BEFORE || '')
  const end = Date.parse(env.C1_REHEARSAL_EXPIRES_AT || '')
  if (env.VERCEL_ENV !== 'preview' || env.C1_REHEARSAL_SYNTHETIC !== 'true' ||
      env.C1_REHEARSAL_BASE !== C1_BASE || !Number.isFinite(start) || !Number.isFinite(end) ||
      end <= start || end - start > 60 * 60 * 1000 || now < start || now >= end ||
      !/^[a-f0-9]{64}$/.test(env.C1_REHEARSAL_TOKEN_SHA256 || '')) refusal()
  return { start, end }
}

export function c1AllowedPath(path: string, method: string) {
  if (method === 'POST') return path === '/api/auth/login' || path === '/api/auth/logout'
  if (method !== 'GET' && method !== 'HEAD') return false
  if (/^\/_next\/static\/[A-Za-z0-9_./%\-]+$/.test(path) && !path.includes('..')) return true
  return ['/login', '/dashboard', '/leads', '/clients', '/cases', '/favicon.svg',
    '/favicon.png', '/favicon.ico', '/api/auth/me', '/api/leads', '/api/clients',
    '/api/cases'].includes(path)
}

export async function c1RequestAllowed(env: Environment, path: string, method: string, token: string | null, now = Date.now()) {
  try {
    c1Window(env, now)
    if (!c1AllowedPath(path, method) || !token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return false
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
    const actual = Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('')
    let difference = 0
    const expected = env.C1_REHEARSAL_TOKEN_SHA256!
    for (let i = 0; i < 64; i++) difference |= actual.charCodeAt(i) ^ expected.charCodeAt(i)
    return difference === 0
  } catch { return false }
}

export function c1Connection(env: Environment) {
  c1Window(env)
  let url: URL
  try { url = new URL(env.DATABASE_URL || '') } catch { return refusal() }
  const role = env.C1_REHEARSAL_ROLE || ''
  // This fresh, test-only role prefix excludes owner/maintenance/private-MCP actors.
  if (!/^legalhub_c1_[a-z0-9]{12,32}$/.test(role) ||
      !/^[a-f0-9]{64}$/.test(env.C1_REHEARSAL_TARGET_SHA256 || '') ||
      url.protocol !== 'postgresql:' || url.pathname !== '/postgres' || url.port !== '6543' ||
      !/^aws-[0-9]+-eu-west-1\.pooler\.supabase\.com$/.test(url.hostname) ||
      !new RegExp('^' + role + '\\.[a-z0-9]{20}$').test(decodeURIComponent(url.username)) ||
      !url.password || url.searchParams.get('sslmode') !== 'require' ||
      url.searchParams.get('sslaccept') !== 'strict' || url.searchParams.get('sslcert') !== C1_CA_PATH ||
      url.searchParams.get('pgbouncer') !== 'true' || url.searchParams.has('sslrootcert')) refusal()
  const permitted = new Set(['schema','sslmode','sslaccept','sslcert','pgbouncer','connection_limit','connect_timeout','socket_timeout','pool_timeout'])
  for (const [key] of url.searchParams) if (!permitted.has(key) || url.searchParams.getAll(key).length !== 1) refusal()
  if (url.searchParams.get('schema') && url.searchParams.get('schema') !== 'public') refusal()
  return { url, role, target: `${url.hostname}:${url.port}/${url.pathname.slice(1)}|${decodeURIComponent(url.username)}` }
}

export function c1MetadataSafe(row: any, role: string) {
  if (!row || row.database !== 'postgres' || row.role !== role || row.session !== role ||
      row.read_only !== 'on' || typeof row.backend_tls !== 'boolean') refusal()
  for (const key of ['super', 'createRole', 'createDb', 'replication', 'bypassRls']) {
    if (row.flags?.[key] !== false) refusal()
  }
  if (row.flags.login !== true) refusal()
  return { identityMatched: true, readOnly: true, administrativeFlagsAbsent: true,
    backendTls: row.backend_tls }
}

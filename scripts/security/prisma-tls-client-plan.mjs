// Offline preparation only. Never connect, install credentials, or print a URL.
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const refuse = () => { throw Error('PRISMA_TLS_PLAN_REFUSED') }
const exactKeys = (value, names) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(k => !names.includes(k)) || names.some(k => !(k in value))) refuse()
}

export function preparePrismaTlsPlan(input) {
  exactKeys(input, ['url', 'approved', 'mode', 'caPath'])
  exactKeys(input.approved, ['host', 'port', 'username', 'database'])
  if (typeof input.url !== 'string' || input.url.length > 16384 || /[\r\n\0]/.test(input.url)) refuse()
  if (!['direct', 'session', 'transaction'].includes(input.mode) ||
      typeof input.caPath !== 'string' || !path.posix.isAbsolute(input.caPath) ||
      path.posix.normalize(input.caPath) !== input.caPath ||
      !/^\/var\/task\/certs\/[a-zA-Z0-9._-]+\.pem$/.test(input.caPath)) refuse()
  let url
  try { url = new URL(input.url) } catch { refuse() }
  const expectedPort = input.mode === 'transaction' ? 6543 : 5432
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.hash ||
      !url.username || !url.password || url.hostname !== input.approved.host ||
      Number(url.port || 5432) !== input.approved.port || input.approved.port !== expectedPort ||
      decodeURIComponent(url.username) !== input.approved.username ||
      decodeURIComponent(url.pathname.slice(1)) !== input.approved.database) refuse()

  const before = new Map(), changed = []
  for (const [name, value] of url.searchParams) {
    if (before.size >= 64 || name !== name.toLowerCase() || before.has(name)) refuse()
    if (name.startsWith('ssl') && !['sslmode', 'sslaccept', 'sslcert'].includes(name)) refuse()
    before.set(name, value)
  }
  if (before.has('sslmode') && !['disable', 'allow', 'prefer', 'require', 'verify-ca', 'verify-full'].includes(before.get('sslmode'))) refuse()
  if (before.has('sslaccept') && !['strict', 'accept_invalid_certs'].includes(before.get('sslaccept'))) refuse()
  if (before.has('pgbouncer') && !['true', 'false'].includes(before.get('pgbouncer'))) refuse()
  if (input.mode !== 'transaction' && before.get('pgbouncer') === 'true') refuse()
  const original = {username: url.username, password: url.password, hostname: url.hostname, port: url.port, pathname: url.pathname}
  const set = (name, value) => {
    if (url.searchParams.get(name) !== value) {
      changed.push({name, previous: name === 'sslcert' ? (before.has(name) ? 'existing-private-path' : 'absent') : before.get(name) ?? 'absent', proposed: value})
      url.searchParams.set(name, value)
    }
  }
  set('sslmode', 'require'); set('sslaccept', 'strict'); set('sslcert', input.caPath)
  if (input.mode === 'transaction') set('pgbouncer', 'true')
  if (Object.entries(original).some(([k, v]) => url[k] !== v)) refuse()
  for (const [name, value] of before) {
    if (!['sslmode', 'sslaccept', 'sslcert', 'pgbouncer'].includes(name) && url.searchParams.get(name) !== value) refuse()
  }
  return {
    candidateUrl: url.href,
    redacted: {
      event: 'PRISMA_TLS_OFFLINE_PLAN', mode: input.mode,
      changes: changed, hostCredentialDatabasePreserved: true,
      unrelatedQueryValuesPreserved: true, connectionLimitsChanged: false,
      proposedRuntimeCaPath: input.caPath, runtimeCaPathAttested: false,
      deployedSensitiveValueAttested: false, databaseConnectionAttempted: false,
      configurationInstalled: false, readyToDeployOrEnforce: false,
    },
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  try {
    if (process.argv.length !== 3 || process.argv[2] !== '--redacted') refuse()
    let size = 0
    const chunks = []
    for await (const chunk of process.stdin) {
      size += chunk.length
      if (size > 32768) refuse()
      chunks.push(chunk)
    }
    const input = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(Buffer.concat(chunks)))
    console.log(JSON.stringify(preparePrismaTlsPlan(input).redacted))
  } catch {
    console.error('PRISMA_TLS_PLAN_REFUSED')
    process.exitCode = 1
  }
}

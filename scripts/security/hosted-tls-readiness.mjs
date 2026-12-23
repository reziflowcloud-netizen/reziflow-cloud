// Inactive probe factory, NOT an application route. No credentials or env read
// on import. Deployment/credential installation requires a separate window.
import {createHash, timingSafeEqual, X509Certificate} from 'node:crypto'
import {readFile, realpath} from 'node:fs/promises'
import path from 'node:path'

const fingerprint = '80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA'
const reply = (status, event, evidence) => new Response(JSON.stringify({event, ...evidence}), {status, headers: {'Content-Type':'application/json', 'Cache-Control':'no-store'}})
const deny = () => { throw Error('TLS_READINESS_REFUSED') }

export function createTlsReadinessProbe(config, dependencies = {}) {
  const now = dependencies.now ?? Date.now
  const makeClient = dependencies.makeClient ?? (async url => {
    const {PrismaClient} = await import('@prisma/client')
    return new PrismaClient({datasourceUrl:url, log:[]})
  })
  let busy = false
  return async request => {
    if (request.method !== 'GET' || request.body || new URL(request.url).search) return reply(405,'TLS_READINESS_REFUSED')
    if (config?.environment !== 'preview') return reply(404,'TLS_READINESS_DISABLED')
    const start = Date.parse(config.notBefore), end = Date.parse(config.expiresAt), at = now()
    if (!Number.isFinite(start) || !Number.isFinite(end) || end-start>3600000 || end<=start || at<start || at>=end) return reply(404,'TLS_READINESS_DISABLED')
    const bearer = request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43,128})$/)?.[1]
    if (!bearer || !/^[a-f0-9]{64}$/.test(config.tokenSHA256 ?? '')) return reply(401,'TLS_READINESS_REFUSED')
    if (!timingSafeEqual(createHash('sha256').update(bearer).digest(),Buffer.from(config.tokenSHA256,'hex'))) return reply(401,'TLS_READINESS_REFUSED')
    if (busy) return reply(429,'TLS_READINESS_BUSY')
    busy = true
    let client
    try {
      if (!/^[a-f0-9]{40}$/.test(config.sourceRevision ?? '') || !/^[a-f0-9]{64}$/.test(config.expectedBinding ?? '')) deny()
      const caPath = path.resolve(config.runtimeRoot,'certs/supabase-prod-ca-2021.pem')
      if (await realpath(caPath) !== caPath) deny()
      const caBytes = await readFile(caPath), cert = new X509Certificate(caBytes)
      if (!cert.ca || cert.fingerprint256 !== fingerprint || caBytes.includes('PRIVATE KEY') || Date.parse(cert.validTo)<=at) deny()
      const u = new URL(config.databaseUrl)
      if (!['postgres:', 'postgresql:'].includes(u.protocol) || u.hash || !u.password || u.hostname!==config.approvedHost ||
          !/^legalhub_mcp_runtime\.[a-z0-9]{20}$/.test(decodeURIComponent(u.username)) ||
          decodeURIComponent(u.username)!==config.approvedUsername || u.pathname!=='/postgres' ||
          !['5432','6543'].includes(u.port)) deny()
      const seen = new Set()
      for (const [k] of u.searchParams) { if (seen.has(k) || k!==k.toLowerCase()) deny(); seen.add(k) }
      if (u.searchParams.get('sslmode')!=='require' || u.searchParams.get('sslaccept')!=='strict' ||
          u.searchParams.get('sslcert')!==caPath || u.searchParams.get('connection_limit')!=='1' ||
          (u.port==='6543' ? u.searchParams.get('pgbouncer')!=='true' : u.searchParams.get('pgbouncer')==='true') ||
          [...seen].some(k=>k.startsWith('ssl')&&!['sslmode','sslaccept','sslcert'].includes(k))) deny()
      for (const name of ['connect_timeout','pool_timeout','socket_timeout']) {
        const n = Number(u.searchParams.get(name)); if (!Number.isInteger(n) || n<1 || n>10) deny()
      }
      async function metadata(db) {
        if (now()>=end) deny()
        await db.$transaction(async tx => {
          await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
          await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3000ms'")
          const [row] = await tx.$queryRawUnsafe(`SELECT current_database() AS database,current_user AS role,session_user AS session,
            current_setting('transaction_read_only') AS read_only,
            (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls,
            encode(sha256(convert_to(s.system_identifier::text||':'||d.oid::text,'UTF8')),'hex') AS binding
            FROM pg_control_system() s CROSS JOIN pg_database d WHERE d.datname=current_database()`)
          if (!row || row.database!=='postgres' || row.role!=='legalhub_mcp_runtime' || row.session!==row.role ||
              row.read_only!=='on' || row.tls!==true || row.binding!==config.expectedBinding) deny()
        }, {maxWait:5000,timeout:10000})
      }
      client = await makeClient(u.href)
      await metadata(client); await metadata(client)
      await client.$disconnect(); client = undefined
      client = await makeClient(u.href); await metadata(client)
      if (now()>=end) deny()
      return reply(200,'HOSTED_TLS_METADATA_PASS', {
        sourceRevision:config.sourceRevision, runtimeCaPath:caPath,
        caFingerprintVerified:true, strictClientOptions:true, readOnly:true,
        privateRoleAndBindingVerified:true, backendTls:true, coldWarmReconnectChecks:3,
        crmDataRead:false, configurationChanged:false, productionAttested:false,
      })
    } catch (error) {
      const code = ['P1001','P1011','P2024','P2037'].includes(error?.code) ? error.code : 'REFUSED'
      return reply(503,'TLS_READINESS_REFUSED',{code})
    } finally {
      if (client) { try { await client.$disconnect() } catch {} }
      busy = false
    }
  }
}

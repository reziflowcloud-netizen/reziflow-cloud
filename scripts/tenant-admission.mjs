// Run from the trusted operator profile only. The profile supplies the
// credentials and an independent expected target through a noninteractive pipe.
import { createHash, createPrivateKey, createPublicKey, randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'

const sha256 = value => createHash('sha256').update(value).digest('hex')
const fingerprint = key => sha256(key.export({ type: 'spki', format: 'der' }))
const check = ok => { if (!ok) throw Error('ADMISSION_REFUSED') }
const matches = (entry, pair) => entry?.id === pair.id && entry.organizationId === pair.organizationId &&
  entry.reference === pair.reference

export async function executeAdmission(command, input, api) {
  check(['plan', 'apply'].includes(command))
  const { action, bridge, target } = input
  check(['admit','revoke'].includes(action))
  const { issuer, crmOrigin, organizationId, id, peerSha256 } = target
  const { config, tenantAccess } = bridge
  check(config.enabled === true && config.pilot === 'TestRezidents' && tenantAccess?.enabled === true &&
    config.pin?.organizationId && config.pin.id && config.pin.organizationId !== organizationId && config.pin.id !== id)
  check(issuer === config.issuer && crmOrigin === config.crmOrigin && new URL(issuer).protocol === 'https:' &&
    new URL(issuer).origin + '/api/legalhub' === issuer && new URL(crmOrigin).protocol === 'https:' &&
    new URL(crmOrigin).origin === crmOrigin && new URL(issuer).hostname !== new URL(crmOrigin).hostname)
  check(Number.isSafeInteger(id) && id > 0 && typeof organizationId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(organizationId))
  const peer = createPublicKey(tenantAccess.peer)
  const signing = createPublicKey(createPrivateKey(bridge.signing))
  check(peer.asymmetricKeyType === 'ed25519' && signing.asymmetricKeyType === 'ed25519' && !peer.equals(signing) &&
    fingerprint(peer) === peerSha256)
  const prior = await api.tenantAdmitted(organizationId)
  const reference = input.reference ?? (command === 'plan' ?
    (action === 'admit' ? 'consent-' + randomUUID() : prior?.reference) : undefined)
  check(typeof reference === 'string' && /^[a-zA-Z0-9._:-]{8,128}$/.test(reference))
  const pair = { id, organizationId, reference }
  check(action === 'admit' ? prior === null : matches(prior, pair))
  // Return only explicit non-secret fields. Do not copy the raw input.
  const plan = { action, target: { issuer, crmOrigin, peerSha256, organizationId, id }, reference }
  const planHash = sha256(JSON.stringify([plan, fingerprint(signing)]))
  if (command === 'plan') return { ...plan, planHash }
  check(input.planHash === planHash)
  // The issuer enforces the same compare-and-set inside its tenant lock.
  const enabled = action === 'admit'
  check(await api.tenantAdmission(pair, enabled) === true)
  const result = await api.tenantAdmitted(organizationId)
  check(enabled ? matches(result, pair) : result === null)
  return { ...plan, verified: true }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    check(!process.stdin.isTTY && !process.env.VERCEL && process.argv.length === 3)
    let raw = ''
    process.stdin.setEncoding('utf8')
    for await (const part of process.stdin) {
      raw += part
      check(raw.length <= 65536)
    }
    const input = JSON.parse(raw)
    process.env.MCP_BRIDGE_ENABLED = 'true'
    process.env.BRIDGE_CONFIG = JSON.stringify(input.bridge)
    const api = await import('../src/lib/mcp/tenantBridge.mjs')
    console.log(JSON.stringify(await executeAdmission(process.argv[2], input, api)))
  } catch {
    // An ambiguous result must be reconciled before another write.
    console.error('ADMISSION_UNCONFIRMED')
    process.exitCode = 1
  }
}

// Offline, private input only. Never read or log any runtime credentials.
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { parseHostedManifest, providerCallbacks } from '../src/lib/mcp/hostingConfig.mjs'

const hash = z.string().regex(/^[0-9a-f]{64}$/)
const id = z.string().trim().min(8).max(128)
const schema = z.strictObject({
  raw: z.string(),
  expected: z.strictObject({
    manifestSHA256: hash,
    organization: z.string().trim().min(1).max(80),
    consentActorId: z.number().int().positive(),
    consentReference: id,
    releaseHash: hash,
    crmBinding: hash,
    privateBinding: hash,
    crmRole: z.string().min(1),
    privateRole: z.string().min(1),
    ChatGPT: id,
    Claude: id,
  })
})

async function preflight() {
  const chunks = []
  let bytes = 0
  for await (const chunk of process.stdin) {
    bytes += chunk.length
    if (bytes > 65536) return false
    chunks.push(chunk)
  }
  const input = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
  const {raw, expected} = schema.parse(JSON.parse(input))
  if (Buffer.byteLength(raw)>16384 || createHash('sha256').update(raw).digest('hex')!==expected.manifestSHA256) return false
  const checked = parseHostedManifest(raw)
  if (checked.pilots.length !== 1) return false
  const [pilot] = checked.pilots
  for (const field of ['organization','consentActorId','consentReference','releaseHash']) {
    if (pilot[field] !== expected[field]) return false
  }
  for (const field of ['crmBinding','privateBinding','crmRole','privateRole']) {
    if (checked[field] !== expected[field]) return false
  }
  for (const [provider, uri] of Object.entries(providerCallbacks)) {
    const client = checked.clients.find(c => c.redirect_uris[0] === uri)
    if (!client || client.client_id !== expected[provider]) return false
  }
  return true
}

if (await preflight().catch(() => false)) {
  console.log('PILOT_MANIFEST_MATCH offline only, one company, two client registrations. No activation.')
} else {
  console.error('PILOT_MANIFEST_REFUSED')
  process.exitCode = 1
}

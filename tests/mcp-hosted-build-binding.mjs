// Pure synthetic identity-artifact boundary tests: no environment, files,
// servers, database, provider, credentials or application activation.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  compileVercelBuildBinding,
  verifyVercelBuildBinding,
} from '../scripts/security/mcp-hosted-build-binding.mjs'

const options = {
  approvedProjectId: 'prj_syntheticBinding0001',
  environment: 'preview',
  sourceCommit: 'a'.repeat(40),
  policySha256: 'b'.repeat(64),
}
const system = {
  VERCEL: '1',
  VERCEL_PROJECT_ID: options.approvedProjectId,
  VERCEL_DEPLOYMENT_ID: 'dpl_syntheticBinding0001',
  VERCEL_ENV: options.environment,
  VERCEL_GIT_COMMIT_SHA: options.sourceCommit,
}
const verify = (artifact, env = system, raw = artifact.json,
  hash = artifact.sha256, policy = options.policySha256) =>
  verifyVercelBuildBinding(raw, hash, policy, env)
const refused = run => assert.throws(run, /^Error: MCP_BUILD_BINDING_REFUSED$/)
const sha = value => createHash('sha256').update(value).digest('hex')

test('hosted build identity is packaged canonically and runtime-matched without changing inputs or capacity', () => {
  const before = JSON.stringify({ options, system })
  const artifact = compileVercelBuildBinding(options, system)
  assert.equal(verify(artifact).deploymentId, system.VERCEL_DEPLOYMENT_ID)
  assert.equal(artifact.binding.enabled, false)
  assert.equal(Object.isFrozen(artifact.binding), true)
  assert.equal('capacity' in artifact.binding, false)
  assert.equal('secret' in artifact.binding, false)
  assert.equal(JSON.stringify({ options, system }), before)
})

test('missing local/prebuilt system identities and every runtime identity mismatch refuse', () => {
  for (const field of Object.keys(system)) {
    const missing = { ...system }
    delete missing[field]
    refused(() => compileVercelBuildBinding(options, missing))
    refused(() => verify(compileVercelBuildBinding(options, system), {
      ...system,
      [field]: 'synthetic-mismatch',
    }))
  }
  refused(() => compileVercelBuildBinding({
    ...options, approvedProjectId: 'prj_differentSynthetic0001',
  }, system))
  refused(() => compileVercelBuildBinding({
    ...options, sourceCommit: 'c'.repeat(40),
  }, system))
  refused(() => compileVercelBuildBinding(options, {
    ...system, VERCEL_DEPLOYMENT_ID: 'custom-prebuilt-id',
  }))
})

test('tampered, noncanonical, extra-field, activated and policy-substituted artifacts refuse', () => {
  const artifact = compileVercelBuildBinding(options, system)
  refused(() => verify(artifact, system, artifact.json + ' '))
  refused(() => verify(artifact, system, artifact.json, artifact.sha256, 'c'.repeat(64)))
  for (const patch of [
    { enabled: true },
    { capacity: { status: 'verified' } },
    { projectId: 'prj_differentSynthetic0001' },
    { version: 2 },
    { policySha256: '0'.repeat(64) },
  ]) {
    const raw = JSON.stringify({ ...artifact.binding, ...patch })
    refused(() => verify(artifact, system, raw, sha(raw)))
  }
  const reordered = JSON.stringify(Object.fromEntries(Object.entries(artifact.binding).reverse()))
  refused(() => verify(artifact, system, reordered, sha(reordered)))
})

// Offline preparation helper only; not imported by the serving application.
// A future approved Vercel-hosted build can package this nonsecret identity
// separately from private profile/key material. It never issues a capacity
// receipt, changes environment variables or authorizes activation.
import { createHash } from 'node:crypto'

const digest = /^[a-f0-9]{64}$/
const commit = /^[a-f0-9]{40}$/
const project = /^prj_[A-Za-z0-9]{8,80}$/
const deployment = /^dpl_[A-Za-z0-9]{8,100}$/
const keys = ['deploymentId', 'enabled', 'environment', 'kind', 'policySha256', 'projectId', 'sourceCommit', 'version']
const sha = value => createHash('sha256').update(value).digest('hex')
function refused() { throw Error('MCP_BUILD_BINDING_REFUSED') }

function strictIdentity(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).sort().join(',') !== keys.join(',')
      || value.version !== 1 || value.kind !== 'vercel-build-identity-v1'
      || value.enabled !== false
      || !['projectId', 'deploymentId', 'environment', 'sourceCommit', 'policySha256'].every(key => typeof value[key] === 'string')
      || !project.test(value.projectId)
      || !deployment.test(value.deploymentId)
      || !['preview', 'production'].includes(value.environment)
      || !commit.test(value.sourceCommit) || !digest.test(value.policySha256)) refused()
  return {
    version: 1,
    kind: value.kind,
    projectId: value.projectId,
    deploymentId: value.deploymentId,
    environment: value.environment,
    sourceCommit: value.sourceCommit,
    policySha256: value.policySha256,
    enabled: false,
  }
}

function platformMatches(binding, system) {
  if (!system || system.VERCEL !== '1'
      || system.VERCEL_PROJECT_ID !== binding.projectId
      || system.VERCEL_DEPLOYMENT_ID !== binding.deploymentId
      || system.VERCEL_ENV !== binding.environment
      || system.VERCEL_GIT_COMMIT_SHA !== binding.sourceCommit) refused()
}

export function compileVercelBuildBinding({ approvedProjectId, environment, sourceCommit, policySha256 }, system) {
  const binding = strictIdentity({
    version: 1,
    kind: 'vercel-build-identity-v1',
    projectId: approvedProjectId,
    deploymentId: system?.VERCEL_DEPLOYMENT_ID,
    environment,
    sourceCommit,
    policySha256,
    enabled: false,
  })
  platformMatches(binding, system)
  const json = JSON.stringify(binding)
  return Object.freeze({ json, sha256: sha(json), binding: Object.freeze(binding) })
}

export function verifyVercelBuildBinding(raw, expectedSha256, expectedPolicySha256, system) {
  try {
    if (typeof raw !== 'string' || Buffer.byteLength(raw) > 2048
        || !digest.test(expectedSha256) || !digest.test(expectedPolicySha256)
        || sha(raw) !== expectedSha256) refused()
    const binding = strictIdentity(JSON.parse(raw))
    if (JSON.stringify(binding) !== raw || binding.policySha256 !== expectedPolicySha256) refused()
    platformMatches(binding, system)
    return Object.freeze(binding)
  } catch { refused() }
}

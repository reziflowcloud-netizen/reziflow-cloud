// Server/Edge-only immutable build identity. Never import from client code.
// No Node-only APIs: Node and Edge independently hash the returned canonical JSON.
const sha256 = /^[a-f0-9]{64}$/;
const sha1 = /^[a-f0-9]{40}$/;
const projectId = /^prj_[A-Za-z0-9]{8,80}$/;
const deploymentId = /^dpl_[A-Za-z0-9]{8,100}$/;
const fields = ['deploymentId','enabled','environment','kind','policySha256','projectId','sourceCommit','version'];
/** @returns {never} */
const fail = () => { throw Error('MCP_APPLICATION_BUILD_IDENTITY_REFUSED'); };

/** @returns {{json:string, sha256:string}} */
export function applicationBuildIdentityDocument(artifact, env, policySha256) {
  try {
    if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)
        || Object.keys(artifact).sort().join(',') !== 'json,sha256'
        || typeof artifact.json !== 'string' || artifact.json.length > 2048
        || !sha256.test(artifact.sha256) || !sha256.test(policySha256)) fail();
    const value = JSON.parse(artifact.json);
    if (!value || Array.isArray(value) || Object.keys(value).sort().join(',') !== fields.join(',')
        || value.version !== 1 || value.kind !== 'vercel-build-identity-v1' || value.enabled !== false
        || !projectId.test(value.projectId) || !deploymentId.test(value.deploymentId)
        || !sha1.test(value.sourceCommit) || !sha256.test(value.policySha256)
        || !['preview','production'].includes(value.environment)
        || value.policySha256 !== policySha256) fail();
    const canonical = JSON.stringify({ version:1, kind:value.kind, projectId:value.projectId,
      deploymentId:value.deploymentId, environment:value.environment,
      sourceCommit:value.sourceCommit, policySha256:value.policySha256, enabled:false });
    if (canonical !== artifact.json || env.VERCEL !== '1'
        || env.VERCEL_PROJECT_ID !== value.projectId
        || env.VERCEL_DEPLOYMENT_ID !== value.deploymentId
        || env.VERCEL_ENV !== value.environment
        || env.VERCEL_GIT_COMMIT_SHA !== value.sourceCommit) fail();
    const inputs = { MCP_BUILD_BINDING_MODE:'vercel-hosted-v1',
      MCP_BUILD_BINDING_PROJECT_ID:value.projectId, MCP_BUILD_BINDING_ENVIRONMENT:value.environment,
      MCP_BUILD_BINDING_SOURCE_COMMIT:value.sourceCommit, MCP_BUILD_BINDING_POLICY_SHA256:value.policySha256 };
    for (const [name, expected] of Object.entries(inputs)) {
      if (env[name] !== undefined && env[name] !== expected) fail();
    }
    return { json:canonical, sha256:artifact.sha256 };
  } catch { return fail(); }
}

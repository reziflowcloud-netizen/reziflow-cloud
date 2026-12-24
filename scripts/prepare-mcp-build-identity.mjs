// Local build step only: no network, credentials, database or capacity attestation.
import { randomUUID } from 'node:crypto';
import { readFileSync, lstatSync, openSync, writeFileSync, fsyncSync, closeSync, renameSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compileVercelBuildBinding } from './security/mcp-hosted-build-binding.mjs';

const header = '// Generated MCP identity only. Contains no keys, credentials or capacity receipt.';
const inputNames = ['MCP_BUILD_BINDING_MODE','MCP_BUILD_BINDING_PROJECT_ID','MCP_BUILD_BINDING_ENVIRONMENT','MCP_BUILD_BINDING_SOURCE_COMMIT','MCP_BUILD_BINDING_POLICY_SHA256'];
const fail = () => { throw Error('MCP_BUILD_IDENTITY_PREPARATION_REFUSED'); };
export function prepareApplicationBuildIdentity(env) {
  if (!env.MCP_BUILD_BINDING_MODE) {
    if (inputNames.some(name => env[name] !== undefined)
        || (env.MCP_DATA_MODE === 'production' && (env.MCP_HOSTED_PROFILE_MODE || env.MCP_ENABLED === 'true'))) fail();
    return null;
  }
  if (env.MCP_BUILD_BINDING_MODE !== 'vercel-hosted-v1') fail();
  const built = compileVercelBuildBinding({ approvedProjectId:env.MCP_BUILD_BINDING_PROJECT_ID,
    environment:env.MCP_BUILD_BINDING_ENVIRONMENT, sourceCommit:env.MCP_BUILD_BINDING_SOURCE_COMMIT,
    policySha256:env.MCP_BUILD_BINDING_POLICY_SHA256 }, env);
  return { json:built.json, sha256:built.sha256 };
}
export function applicationBuildIdentitySource(artifact) {
  return header + '\n/** @type {null | {json:string, sha256:string}} */\nconst identity = '
    + JSON.stringify(artifact) + ';\nexport default identity;\n';
}
function writeBuildIdentity(env) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const target = join(root, 'src/lib/mcp/generatedBuildIdentity.mjs');
  if (!readFileSync(target, 'utf8').startsWith(header) || lstatSync(target).isSymbolicLink()) fail();
  const artifact = prepareApplicationBuildIdentity(env);
  const source = applicationBuildIdentitySource(artifact);
  // The explicit identity format contains only nonsecret fields, never a profile.
  const temp = join(dirname(target), '.generated-build-identity-' + randomUUID() + '.tmp');
  let fd;
  try {
    fd = openSync(temp, 'wx', 0o600); writeFileSync(fd, source); fsyncSync(fd); closeSync(fd); fd = undefined;
    renameSync(temp, target);
  } finally { if (fd !== undefined) closeSync(fd); try { unlinkSync(temp); } catch (error) { if (error.code !== 'ENOENT') throw error; } }
  console.log(artifact ? 'MCP_BUILD_IDENTITY_PREPARED_BOUND_DEFAULT_OFF' : 'MCP_BUILD_IDENTITY_PREPARED_ORDINARY_OFF');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { writeBuildIdentity(process.env); } catch { console.error('MCP_BUILD_IDENTITY_PREPARATION_REFUSED'); process.exitCode = 1; }
}

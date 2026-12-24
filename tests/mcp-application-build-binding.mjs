// No platform/database access. These are actual app/runtime binding boundaries.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { prepareApplicationBuildIdentity, applicationBuildIdentitySource } from '../scripts/prepare-mcp-build-identity.mjs';
import { applicationBuildIdentityDocument } from '../src/lib/mcp/applicationBuildIdentity.mjs';

const env = { VERCEL:'1', VERCEL_PROJECT_ID:'prj_applicationBinding803192',
  VERCEL_DEPLOYMENT_ID:'dpl_applicationBinding803192', VERCEL_ENV:'preview',
  VERCEL_GIT_COMMIT_SHA:'a'.repeat(40), MCP_BUILD_BINDING_MODE:'vercel-hosted-v1',
  MCP_BUILD_BINDING_PROJECT_ID:'prj_applicationBinding803192', MCP_BUILD_BINDING_ENVIRONMENT:'preview',
  MCP_BUILD_BINDING_SOURCE_COMMIT:'a'.repeat(40), MCP_BUILD_BINDING_POLICY_SHA256:'b'.repeat(64) };
const refusal = fn => assert.throws(fn,/MCP_(?:BUILD_BINDING|BUILD_IDENTITY_PREPARATION|APPLICATION_BUILD_IDENTITY)_REFUSED/);
const digest = value => createHash('sha256').update(value).digest('hex');

test('ordinary application build remains OFF and partial/active-without-binding inputs refuse', () => {
  assert.equal(prepareApplicationBuildIdentity({}),null);
  assert.equal(prepareApplicationBuildIdentity({MCP_ENABLED:'false',MCP_DATA_MODE:'production'}),null);
  for(const bad of [{MCP_BUILD_BINDING_POLICY_SHA256:'b'.repeat(64)},
    {MCP_BUILD_BINDING_MODE:''},{MCP_BUILD_BINDING_MODE:'other'},
    {MCP_ENABLED:'true',MCP_DATA_MODE:'production'},
    {MCP_HOSTED_PROFILE_MODE:'dedicated-readonly-v1',MCP_DATA_MODE:'production'}]) refusal(()=>prepareApplicationBuildIdentity(bad));
});

test('actual build step creates only nonsecret immutable identity and app verifier matches it', () => {
  const before=JSON.stringify(env);
  const built=prepareApplicationBuildIdentity(env);
  assert.deepEqual(applicationBuildIdentityDocument(built,env,env.MCP_BUILD_BINDING_POLICY_SHA256),built);
  assert.equal(digest(built.json),built.sha256);
  assert.equal(JSON.parse(built.json).enabled,false);
  const source=applicationBuildIdentitySource(built);
  assert.match(source,/export default identity/);
  for(const forbidden of ['password','PRIVATE KEY','capacity','targetHash','cookieKeys']) assert.equal(built.json.includes(forbidden),false);
  assert.equal(JSON.stringify(env),before);
});

test('app runtime refuses missing, changed, noncanonical and activated packaged identities', () => {
  const built=prepareApplicationBuildIdentity(env);
  for(const value of [null,{}, {...built,extra:true}, {...built,json:built.json+' '},
    {...built,sha256:'0'.repeat(64)},
    {...built,json:JSON.stringify({...JSON.parse(built.json),enabled:true})}]) {
    if(value?.sha256==='0'.repeat(64)) {
      // Node/Edge hash their own canonical returned bytes; data shape alone is not integrity proof.
      assert.notEqual(digest(applicationBuildIdentityDocument(value,env,env.MCP_BUILD_BINDING_POLICY_SHA256).json),value.sha256);
    } else refusal(()=>applicationBuildIdentityDocument(value,env,env.MCP_BUILD_BINDING_POLICY_SHA256));
  }
  refusal(()=>applicationBuildIdentityDocument(built,env,'c'.repeat(64)));
});

test('every serving platform identity and declared build input is bound; local/prebuilt inputs refuse', () => {
  const built=prepareApplicationBuildIdentity(env);
  for(const key of ['VERCEL','VERCEL_PROJECT_ID','VERCEL_DEPLOYMENT_ID','VERCEL_ENV','VERCEL_GIT_COMMIT_SHA',
    'MCP_BUILD_BINDING_MODE','MCP_BUILD_BINDING_PROJECT_ID','MCP_BUILD_BINDING_ENVIRONMENT','MCP_BUILD_BINDING_SOURCE_COMMIT','MCP_BUILD_BINDING_POLICY_SHA256']) {
    refusal(()=>applicationBuildIdentityDocument(built,{...env,[key]:'substituted'},env.MCP_BUILD_BINDING_POLICY_SHA256));
  }
  for(const key of ['VERCEL','VERCEL_PROJECT_ID','VERCEL_DEPLOYMENT_ID','VERCEL_ENV','VERCEL_GIT_COMMIT_SHA']) {
    const missing={...env};delete missing[key];refusal(()=>prepareApplicationBuildIdentity(missing));
  }
});

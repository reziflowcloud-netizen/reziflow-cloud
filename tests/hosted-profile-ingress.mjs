import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash,createHmac,randomBytes} from 'node:crypto'
import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync,realpathSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {compileVercelBuildBinding} from '../scripts/security/mcp-hosted-build-binding.mjs'
import {hostedProfileEdgeConfig,hostedProfileRequestAllowed,verifyHostedProfileIngress,hostedProfileRequestHeaders,verifyHostedProfileNodeProof,canonicalHostedPath,parseHostedIngress} from '../src/lib/mcp/hostedProfileIngress.ts'
import {loginReturnAfterAuthentication} from '../src/lib/hostedProfileLoginReturn.ts'
import {SyntheticInstanceGate} from './fixtures/hosted-profile-transport.mjs'
function fixture(testTransport=true){
  const ingress={kind:'vercel',projectId:'prj_synthetic8027132641',environment:'preview',deploymentId:'dpl_synthetic8027132641'},origin=testTransport?'https://127.0.0.1:3244':'https://pilot.example.invalid'
  const profile={version:2,issuer:origin+'/api/legalhub',projectId:ingress.projectId,deploymentId:ingress.deploymentId,environment:ingress.environment,ingress}
  const raw=JSON.stringify(profile),env={MCP_HOSTED_PROFILE_MODE:'dedicated-readonly-v1',MCP_HOSTED_PROFILE:raw,MCP_HOSTED_PROFILE_SHA256:createHash('sha256').update(raw).digest('hex'),MCP_HOSTED_INGRESS_KEY:randomBytes(48).toString('base64url'),MCP_DATA_MODE:testTransport?'synthetic':'production',...(testTransport?{MCP_HOSTED_TEST_ROOT:'synthetic-unit-no-file-read',MCP_HOSTED_TEST_TRANSPORT_SECRET:randomBytes(48).toString('base64url')}:{VERCEL:'1',VERCEL_PROJECT_ID:ingress.projectId,VERCEL_DEPLOYMENT_ID:ingress.deploymentId,VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)})}
  const artifact=testTransport?null:compileVercelBuildBinding({approvedProjectId:profile.projectId,environment:'preview',sourceCommit:env.VERCEL_GIT_COMMIT_SHA,policySha256:env.MCP_HOSTED_PROFILE_SHA256},env)
  const built=artifact?{json:artifact.json,sha256:artifact.sha256}:null
  return {env,profile,origin,built}
}
test('hosted ingress is default OFF and manifest/platform identities are exact',async()=>{
  assert.equal(await hostedProfileEdgeConfig({}),null)
  const {env,built}=fixture(false);await assert.rejects(hostedProfileEdgeConfig(env),/INGRESS_REFUSED/);const config=await hostedProfileEdgeConfig(env,built)
  await assert.rejects(hostedProfileEdgeConfig(env,{...built,sha256:'0'.repeat(64)}),/INGRESS_REFUSED/)
  assert.equal(config.testTransport,false)
  assert.equal(await verifyHostedProfileIngress(config,env,'GET','/login',config.host,config.host,'https'),true)
  for(const change of [{VERCEL:undefined},{VERCEL_PROJECT_ID:'prj_another8027132641'},{VERCEL_DEPLOYMENT_ID:'dpl_another8027132641'},{VERCEL_ENV:'production'},{MCP_HOSTED_PROFILE_SHA256:'0'.repeat(64)},{MCP_ISOLATED_PILOT_MODE:'loopback-synthetic-v1'},{MCP_HOSTED_INGRESS_KEY:''}])await assert.rejects(hostedProfileEdgeConfig({...env,...change},built),/INGRESS_REFUSED/)
  for(const host of ['evil.invalid',config.host+',evil.invalid'])assert.equal(await verifyHostedProfileIngress(config,env,'GET','/login',host,config.host,'https'),false)
  assert.equal(await verifyHostedProfileIngress(config,env,'GET','/login',config.host,config.host+',evil.invalid','https'),false)
  assert.equal(await verifyHostedProfileIngress(config,env,'GET','/login',config.host,config.host,'https,http'),false)
  assert.throws(()=>parseHostedIngress({...config.ingress,unknown:true}),/INGRESS_REFUSED/)
})
test('test transport requires private server proof; Node proof is separately purposed and request-bound',async()=>{
  const {env}=fixture(),config=await hostedProfileEdgeConfig(env),method='POST',path='/api/auth/login',stamp=String(Date.now())
  const payload=['test-transport',config.digest,config.ingress.deploymentId,method,path,config.host,stamp].join('\n'),proof=createHmac('sha256',env.MCP_HOSTED_TEST_TRANSPORT_SECRET).update(payload).digest('base64url')
  assert.equal(await verifyHostedProfileIngress(config,env,method,path,config.host,config.host,'https',proof,stamp),true)
  assert.equal(await verifyHostedProfileIngress(config,env,method,path,config.host,config.host,'https','forged',stamp),false)
  assert.equal(await verifyHostedProfileIngress(config,env,'GET',path,config.host,config.host,'https',proof,stamp),false)
  assert.equal(await verifyHostedProfileIngress(config,env,method,path,config.host,config.host,'https',proof,String(Date.now()-10000)),false)
  assert.equal(await verifyHostedProfileIngress(config,{...env,VERCEL:'1'},method,path,config.host,config.host,'https',proof,stamp),false)
  const headers=await hostedProfileRequestHeaders(config,env,method,path,new Headers({'x-legalhub-hosted-proof':'attacker','x-forwarded-host':'evil.invalid',forwarded:'host=evil.invalid'}))
  assert.equal(headers.has('forwarded'),false);assert.equal(headers.get('x-forwarded-host'),config.host)
  assert.equal(headers.get('x-legalhub-hosted-method'),method);assert.equal(headers.get('x-legalhub-hosted-path'),path)
  const verify=(m=method,p=path,h=config.host)=>verifyHostedProfileNodeProof(config,env,m,p,h,headers.get('x-legalhub-hosted-proof'),headers.get('x-legalhub-hosted-stamp'))
  assert.equal(await verify(),true);assert.equal(await verify('GET'),false);assert.equal(await verify(method,'/api/auth/logout'),false);assert.equal(await verify(method,path,'evil.invalid'),false)
  assert.equal(await verifyHostedProfileNodeProof(config,env,method,path,config.host,proof,stamp),false,'outer capability cannot be replayed as Node ingress')
})
test('new hosted canonical paths and listener scope refuse alternative targets and producers',()=>{
  const origin='https://pilot.example.invalid'
  for(const path of ['/login','/api/legalhub/mcp','/api/legalhub/oauth/authorize?resource=https%3A%2F%2Fexample.invalid'])assert.equal(canonicalHostedPath(path,origin),path)
  for(const path of ['//evil.invalid','/\\evil.invalid','/api/%2f/mcp','/api/%5c/mcp','/api/../login','/api/./login','/login\n'])assert.equal(canonicalHostedPath(path,origin),null)
  for(const path of ['/login','/settings','/settings/ai-connections','/api/auth/login','/api/auth/me','/api/auth/logout','/api/mcp-connections','/api/legalhub/mcp'])assert.equal(hostedProfileRequestAllowed(path),true)
  for(const path of ['/dashboard','/api/clients','/api/auth/register','/api/internal/notifications','/_next/image','/api/webhooks/meta/lead-ads'])assert.equal(hostedProfileRequestAllowed(path),false)
})
test('hard test admission gate spans revisions/helper restarts and refuses excess before spawning',()=>{
  const root=realpathSync(mkdtempSync(join(tmpdir(),'lh-hosted-gate-unit-')))
  assert.equal(realpathSync(root),resolve(root))
  writeFileSync(join(root,'HOSTED_PROFILE_SYNTHETIC_8027132641'),'hosted-profile-synthetic-only-v1')
  const scope=createHash('sha256').update(randomBytes(32)).digest('hex')
  const oldGate=new SyntheticInstanceGate(root,scope,2),old=oldGate.reserve('dpl_oldRevision802713'),fresh=new SyntheticInstanceGate(root,scope,2),next=fresh.reserve('dpl_newRevision802713')
  try{
    assert.throws(()=>new SyntheticInstanceGate(root,scope,2).reserve('dpl_thirdRevision802713'),/CAPACITY_REFUSED/)
    assert.throws(()=>fresh.release(old,false),/UNKNOWN_PROCESS_REFUSED/)
    assert.throws(()=>new SyntheticInstanceGate(root,'a'.repeat(64),2),/SCOPE_REFUSED/)
    oldGate.release(old,true)
    const restart=new SyntheticInstanceGate(root,scope,2).reserve('dpl_restartRevision802713')
    fresh.release(restart,true)
  }finally{
    fresh.release(next,true)
    unlinkSync(join(root,'credential-set-instance-gate.json'));unlinkSync(join(root,'HOSTED_PROFILE_SYNTHETIC_8027132641'));rmdirSync(root)
  }
})

test('dedicated successful login selects only controls while consent and ordinary returns retain precedence',()=>{
  assert.deepEqual(loginReturnAfterAuthentication(null,'/settings/ai-connections'),{consent:false,path:'/settings/ai-connections'})
  for(const next of ['https://evil.invalid','//evil.invalid','/dashboard','/api/clients'])assert.equal(loginReturnAfterAuthentication(next,'/settings/ai-connections').path,'/settings/ai-connections')
  const consent='/api/legalhub/consent/'+'a'.repeat(32)
  assert.deepEqual(loginReturnAfterAuthentication(consent,'/settings/ai-connections'),{consent:true,path:consent})
  assert.equal(loginReturnAfterAuthentication(null,'https://evil.invalid').path,'/dashboard')
  assert.equal(loginReturnAfterAuthentication(null,undefined).path,'/dashboard')
})

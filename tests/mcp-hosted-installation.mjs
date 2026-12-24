// v4 application configuration only: artificial inputs, no database/network/platform.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,randomBytes} from 'node:crypto';
import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compileVercelBuildBinding} from '../scripts/security/mcp-hosted-build-binding.mjs';
import {hostedProfileConfig,hostedRouteHash,HOSTED_DEAD_DATABASE_URL} from '../src/lib/mcp/hostedProfile.mjs';
import {hostedProfileEdgeConfig,hostedProfileRequestHeaders,verifyHostedProfileNodeProof} from '../src/lib/mcp/hostedProfileIngress.ts';
import {installationCredentialScopeDocument} from '../src/lib/mcp/hostedInstallation.mjs';
const sha=value=>createHash('sha256').update(value).digest('hex');
const signing=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'});
signing.alg='RS256';signing.kid='public-synthetic-installation803419';
function fixture(){
 const root=mkdtempSync(join(tmpdir(),'lh-installation-public-')),ca=join(root,'ca.crt'),bytes='PUBLIC FAKE CA FOR CONFIGURATION ONLY';writeFileSync(ca,bytes);
 const projectId='prj_syntheticInstall803419',environment='preview';
 const roles={auth:'lh_install_auth',reader:'lh_install_reader',private:'lh_install_private',publisher:'lh_install_publisher'};
 const url=(host,role)=>{const u=new URL('postgresql://'+role+':'+randomBytes(32).toString('hex')+'@'+host+':5432/postgres');for(const[k,v]of Object.entries({sslmode:'require',sslaccept:'strict',sslcert:ca}))u.searchParams.set(k,v);return u.href;};
 const auth=url('crm.synthetic.invalid',roles.auth),reader=url('crm.synthetic.invalid',roles.reader),priv=url('private.synthetic.invalid',roles.private),now=Date.now();
 const p={version:4,issuer:'https://mcp.synthetic.invalid/api/legalhub',projectId,environment,sharedDemoBindingSha256:sha('synthetic-demo:99999'),ingress:{kind:'vercel',projectId,environment},
  crm:{targetHash:'1'.repeat(64),routeHash:hostedRouteHash(reader),authRole:roles.auth,readerRole:roles.reader,authCaSha256:sha(bytes),readerCaSha256:sha(bytes),authTransport:{kind:'direct',username:roles.auth},readerTransport:{kind:'direct',username:roles.reader}},
  private:{targetHash:'2'.repeat(64),routeHash:hostedRouteHash(priv),role:roles.private,caSha256:sha(bytes),transport:{kind:'direct',username:roles.private}},publisher:{role:roles.publisher},
  pilots:[{organization:'synthetic-one',consentActorId:101,consentReference:'synthetic-consent-reference',releaseHash:'3'.repeat(64)}],
  clients:[['synthetic-chatgpt','https://chatgpt.com/connector_platform_oauth_redirect'],['synthetic-claude','https://claude.ai/api/mcp/auth_callback']].map(([client_id,uri])=>({client_id,redirect_uris:[uri],response_types:['code'],grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'})),
  capacity:{status:'verified',mechanism:'hard-instance-admission-v1',admissionScope:'credential-set-all-revisions',instanceUnit:'node-runtime-isolate',bindingKind:'project-credential-set-v1',credentialScopeSha256:'0'.repeat(64),reference:'synthetic-qualified-contract-not-live-evidence',verifiedAt:new Date(now-1000).toISOString(),expiresAt:new Date(now+3600000).toISOString(),projectId,hardMaxInstances:2,authPool:1,readerPool:1,privatePool:2,publisherPool:1,publisherInstances:0,crmAllocation:4,privateAllocation:4,crmServerMaxConnections:40,privateServerMaxConnections:40,authRoleLimit:2,readerRoleLimit:2,privateRoleLimit:4,publisherRoleLimit:1,crmClusterHash:'4'.repeat(64),privateClusterHash:'5'.repeat(64),crmTargetHash:'1'.repeat(64),privateTargetHash:'2'.repeat(64),crmRouteHash:hostedRouteHash(reader),privateRouteHash:hostedRouteHash(priv),crmReservedConnections:3,privateReservedConnections:3,crmHeadroom:8,privateHeadroom:8}};
 p.capacity.credentialScopeSha256=sha(installationCredentialScopeDocument(p));
 const base={MCP_HOSTED_PROFILE_MODE:'dedicated-readonly-v1',MCP_HOSTING_MODE:'hosted-profile-v2',MCP_ENABLED:'false',MCP_DATA_MODE:'production',DATABASE_URL:HOSTED_DEAD_DATABASE_URL,VERCEL:'1',VERCEL_PROJECT_ID:projectId,VERCEL_ENV:environment,VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),SHARED_DEMO_BINDING:'synthetic-demo:99999',MCP_HOSTED_AUTH_DATABASE_URL:auth,MCP_ANALYTICS_DATABASE_URL:reader,MCP_PRIVATE_DATABASE_URL:priv,MCP_HOSTED_SESSION_SECRET:randomBytes(48).toString('base64url'),MCP_HOSTED_INGRESS_KEY:randomBytes(48).toString('base64url'),MCP_COOKIE_KEYS:JSON.stringify([randomBytes(48).toString('base64url')]),MCP_JWKS:JSON.stringify({keys:[signing]}),MCP_PRIVATE_KEY:randomBytes(32).toString('base64')};
 const install=(profile=p,deployment='dpl_syntheticInstallOne803419')=>{const raw=JSON.stringify(profile),digest=sha(raw),env={...base,VERCEL_DEPLOYMENT_ID:deployment,MCP_HOSTED_PROFILE:raw,MCP_HOSTED_PROFILE_SHA256:digest};const compiled=compileVercelBuildBinding({approvedProjectId:projectId,environment,sourceCommit:base.VERCEL_GIT_COMMIT_SHA,policySha256:digest},env);return{env,built:{json:compiled.json,sha256:compiled.sha256},raw,digest};};
 return{p,install,close(){unlinkSync(ca);rmdirSync(root);}};
}
async function bothRefuse(f,p,edit={}){const i=f.install(p),env={...i.env,...edit};assert.throws(()=>hostedProfileConfig(env,Date.now(),i.built),/REFUSED/);await assert.rejects(hostedProfileEdgeConfig(env,i.built),/REFUSED/);}

test('v4 template and project credential-set receipt exist before either deployment; Node and Edge derive actual ID without receipt mutation',async()=>{
 const f=fixture();try{
  const before=JSON.stringify(f.p),capacity=JSON.stringify(f.p.capacity),one=f.install(),two=f.install(f.p,'dpl_syntheticInstallTwo803419');
  assert.equal(one.raw,two.raw);assert.equal(one.digest,two.digest);assert.notEqual(one.built.json,two.built.json);
  for(const i of [one,two]){const n=hostedProfileConfig(i.env,Date.now(),i.built),e=await hostedProfileEdgeConfig(i.env,i.built);assert.equal(n.profile.version,4);assert.equal(n.enabled,false);assert.equal(n.profileDigest,i.digest);assert.equal(e.digest,i.digest);assert.equal(n.profile.deploymentId,i.env.VERCEL_DEPLOYMENT_ID);assert.equal(e.ingress.deploymentId,i.env.VERCEL_DEPLOYMENT_ID);assert.deepEqual(n.profile.capacity,f.p.capacity);assert.equal(Object.hasOwn(n.profile.capacity,'deploymentId'),false);assert.equal(n.budget.servingCrm,4);assert.equal(n.budget.servingPrivate,4);}
  assert.equal(JSON.stringify(f.p),before);
 }finally{f.close();}
});

test('v4 forbidden deployment fields, old receipt masquerade and different credential scope refuse in BOTH actual paths',async()=>{
 const f=fixture();try{
  for(const mutate of [p=>p.deploymentId='dpl_unapprovedTemplate803419',p=>p.ingress.deploymentId='dpl_unapprovedTemplate803419',p=>p.capacity.deploymentId='dpl_oldReceipt803419',p=>p.capacity.bindingKind='deployment-v1',p=>p.capacity.credentialScopeSha256='0'.repeat(64),p=>delete p.capacity.credentialScopeSha256,p=>p.capacity.extra='unapproved',p=>p.crm.authRole='other_role',p=>p.private.routeHash='6'.repeat(64),p=>p.capacity.privatePool=1,p=>p.pilots.push({...p.pilots[0],organization:'synthetic-two',consentActorId:202})]){const p=structuredClone(f.p);mutate(p);await bothRefuse(f,p);}
 }finally{f.close();}
});

test('v4 does not manufacture all-revision capacity or headroom from a build; unknown/expired/underallocated contracts refuse',async()=>{
 const f=fixture();try{
  for(const mutate of [p=>p.capacity.status='unknown',p=>p.capacity.mechanism='server-max-only',p=>p.capacity.admissionScope='one-revision',p=>p.capacity.hardMaxInstances=3,p=>p.capacity.crmAllocation=3,p=>p.capacity.authRoleLimit=1,p=>p.capacity.publisherInstances=1,p=>p.capacity.expiresAt=new Date(Date.now()-1000).toISOString(),p=>p.capacity.crmHeadroom=40,p=>p.capacity.crmReservedConnections=39]){const p=structuredClone(f.p);mutate(p);await bothRefuse(f,p);}
 }finally{f.close();}
});

test('v4 artifact/template/runtime/source substitutions refuse and ingress proof binds the actual derived deployment',async()=>{
 const f=fixture();try{
  const a=f.install(),b=f.install(f.p,'dpl_syntheticInstallTwo803419');
  for(const env of [{...a.env,VERCEL_DEPLOYMENT_ID:b.env.VERCEL_DEPLOYMENT_ID},{...a.env,VERCEL_PROJECT_ID:'prj_foreignInstall803419'},{...a.env,VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)},{...a.env,MCP_HOSTED_PROFILE:a.raw+' '},{...a.env,MCP_HOSTED_PROFILE_SHA256:'0'.repeat(64)},{...a.env,MCP_HOSTED_TEST_TRANSPORT_SECRET:randomBytes(48).toString('base64url')}]){assert.throws(()=>hostedProfileConfig(env,Date.now(),a.built),/REFUSED/);await assert.rejects(hostedProfileEdgeConfig(env,a.built),/REFUSED/);}
  for(const built of [null,{...a.built,sha256:'0'.repeat(64)},b.built]){assert.throws(()=>hostedProfileConfig(a.env,Date.now(),built),/REFUSED/);await assert.rejects(hostedProfileEdgeConfig(a.env,built),/REFUSED/);}
  const ea=await hostedProfileEdgeConfig(a.env,a.built),eb=await hostedProfileEdgeConfig(b.env,b.built),headers=await hostedProfileRequestHeaders(ea,a.env,'GET','/login',new Headers());
  const proof=headers.get('x-legalhub-hosted-proof'),stamp=headers.get('x-legalhub-hosted-stamp');assert.equal(await verifyHostedProfileNodeProof(ea,a.env,'GET','/login',ea.host,proof,stamp),true);assert.equal(await verifyHostedProfileNodeProof(eb,b.env,'GET','/login',eb.host,proof,stamp),false);
 }finally{f.close();}
});
import {checkOfflineBudget} from '../scripts/security/mcp-offline-budget.mjs'
test('offline fleet envelope covers overlap, route limits, helpers and shared server reserves',()=>{
 const f=fixture()
 try{
  const p=f.p,c=p.capacity
  const side=k=>({cluster:c[k+'ClusterHash'],route:c[k+'RouteHash'],serverMax:40,reserved:3,
    otherPeak:24,helpers:1,routeAvailable:5})
  const e={scope:c.credentialScopeSha256,reference:c.reference,allRevisions:true,publisherOverlap:false,
    enforcedMax:2,oldPeak:1,newPeak:1,crm:side('crm'),private:side('private')}
  const check=edit=>checkOfflineBudget(p,{...e,...edit})
  assert.equal(check({}),'MODEL_FITS_ONLY')
  for(const edit of [{allRevisions:false},{publisherOverlap:true},{crm:undefined},{oldPeak:-1}])
    assert.equal(check(edit),'EVIDENCE_REFUSED')
  assert.equal(check({oldPeak:2}),'ADMISSION_REFUSED')
  assert.equal(check({scope:'1'.repeat(64)}),'ADMISSION_REFUSED')
  assert.equal(check({crm:{...e.crm,routeAvailable:4}}),'ROUTE_REFUSED')
  assert.equal(check({crm:{...e.crm,otherPeak:25}}),'HEADROOM_REFUSED')
  assert.equal(check({crm:{...e.crm,serverMax:41}}),'TARGET_REFUSED')
  assert.equal(checkOfflineBudget(p,e,Date.now()+86400000),'EVIDENCE_REFUSED')
  c.privateClusterHash=e.private.cluster=e.crm.cluster
  assert.equal(check({}),'HEADROOM_REFUSED')
  e.crm.otherPeak=e.private.otherPeak=11
  assert.equal(check({}),'MODEL_FITS_ONLY')
 }finally{f.close()}
})
test('reported role ceilings fit only an enforced singleton with no rollout overlap',()=>{
 const f=fixture()
 try{
  const p=f.p,c=p.capacity
  Object.assign(c,{hardMaxInstances:1,readerPool:2,authPool:1,privatePool:2,
    authRoleLimit:1,readerRoleLimit:2,privateRoleLimit:2,crmAllocation:3,privateAllocation:2})
  c.credentialScopeSha256=sha(installationCredentialScopeDocument(p))
  const side=k=>({cluster:c[k+'ClusterHash'],route:c[k+'RouteHash'],serverMax:40,reserved:3,
    otherPeak:20,helpers:0,routeAvailable:4})
  const e={scope:c.credentialScopeSha256,reference:c.reference,allRevisions:true,publisherOverlap:false,
    enforcedMax:1,oldPeak:0,newPeak:1,crm:side('crm'),private:side('private')}
  assert.equal(checkOfflineBudget(p,e),'MODEL_FITS_ONLY')
  assert.equal(checkOfflineBudget(p,{...e,oldPeak:1}),'ADMISSION_REFUSED')
  c.hardMaxInstances=2
  c.credentialScopeSha256=sha(installationCredentialScopeDocument(p))
  assert.equal(checkOfflineBudget(p,{...e,enforcedMax:2,scope:c.credentialScopeSha256}),'EVIDENCE_REFUSED')
 }finally{f.close()}
})

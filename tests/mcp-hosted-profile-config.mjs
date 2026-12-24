import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash,generateKeyPairSync,randomBytes} from 'node:crypto'
import {hostedProfileConfig,hostedCapacityBudget,hostedRouteHash,hostedClusterHash,physicalTargetHash,HOSTED_DEAD_DATABASE_URL} from '../src/lib/mcp/hostedProfile.mjs'
const digest=value=>createHash('sha256').update(value).digest('hex')
const signing=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'})
signing.alg='RS256';signing.kid='public-unit-'+randomBytes(8).toString('hex')
function fixture(){
 const root=mkdtempSync(join(tmpdir(),'lh-public-hosted-config-')),ca=join(root,'ca.crt'),bytes='PUBLIC UNIT CA BYTES; NOT A TRANSPORT CERTIFICATE'
 writeFileSync(ca,bytes)
 const projectId='prj_publicunit0001',deploymentId='dpl_publicunit0001',roles={auth:'lh_auth_public_unit',reader:'lh_reader_public_unit',private:'lh_private_public_unit',publisher:'lh_publisher_public_unit'}
 const url=(host,db,role)=>{const u=new URL('postgresql://'+role+':'+randomBytes(32).toString('hex')+'@'+host+':5432/'+db);for(const[k,v]of Object.entries({sslmode:'require',sslaccept:'strict',sslcert:ca}))u.searchParams.set(k,v);return u.href}
 const auth=url('crm.public-unit.invalid','crm',roles.auth),reader=url('crm.public-unit.invalid','crm',roles.reader),priv=url('private.public-unit.invalid','private',roles.private)
 const crmTargetHash=physicalTargetHash('crm','100','1234567890123456789'),privateTargetHash=physicalTargetHash('private','101','1234567890123456789'),cluster=hostedClusterHash('1234567890123456789'),crmRouteHash=hostedRouteHash(reader),privateRouteHash=hostedRouteHash(priv)
 const now=Date.now(),profile={version:2,issuer:'https://pilot.public-unit.invalid/api/legalhub',projectId,deploymentId,environment:'preview',sharedDemoBindingSha256:digest('synthetic-shared-demo:99999'),ingress:{kind:'vercel',projectId,deploymentId,environment:'preview'},
 crm:{targetHash:crmTargetHash,routeHash:crmRouteHash,authRole:roles.auth,readerRole:roles.reader,authCaSha256:digest(bytes),readerCaSha256:digest(bytes)},private:{targetHash:privateTargetHash,routeHash:privateRouteHash,role:roles.private,caSha256:digest(bytes)},publisher:{role:roles.publisher},
 pilots:[{organization:'synthetic-unit-a',consentActorId:101,consentReference:'synthetic-consent-reference',releaseHash:'1'.repeat(64)}],
 clients:[['public-unit-chatgpt','https://chatgpt.com/connector_platform_oauth_redirect'],['public-unit-claude','https://claude.ai/api/mcp/auth_callback']].map(([client_id,uri])=>({client_id,redirect_uris:[uri],response_types:['code'],grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'})),
 capacity:{status:'verified',mechanism:'hard-instance-admission-v1',admissionScope:'credential-set-all-revisions',instanceUnit:'node-runtime-isolate',reference:'synthetic-hard-bound-receipt',verifiedAt:new Date(now-1000).toISOString(),expiresAt:new Date(now+3600000).toISOString(),projectId,deploymentId,hardMaxInstances:2,authPool:1,readerPool:1,privatePool:2,publisherPool:1,publisherInstances:0,crmAllocation:4,privateAllocation:4,crmServerMaxConnections:40,privateServerMaxConnections:40,authRoleLimit:2,readerRoleLimit:2,privateRoleLimit:4,publisherRoleLimit:1,crmClusterHash:cluster,privateClusterHash:cluster,crmTargetHash,privateTargetHash,crmRouteHash,privateRouteHash,crmReservedConnections:3,privateReservedConnections:3,crmHeadroom:8,privateHeadroom:8}}
 const env={MCP_HOSTED_PROFILE_MODE:'dedicated-readonly-v1',MCP_HOSTING_MODE:'hosted-profile-v2',MCP_ENABLED:'true',MCP_DATA_MODE:'production',DATABASE_URL:HOSTED_DEAD_DATABASE_URL,VERCEL:'1',VERCEL_PROJECT_ID:projectId,VERCEL_DEPLOYMENT_ID:deploymentId,VERCEL_ENV:'preview',SHARED_DEMO_BINDING:'synthetic-shared-demo:99999',MCP_HOSTED_AUTH_DATABASE_URL:auth,MCP_ANALYTICS_DATABASE_URL:reader,MCP_PRIVATE_DATABASE_URL:priv,MCP_HOSTED_SESSION_SECRET:randomBytes(48).toString('base64url'),MCP_HOSTED_INGRESS_KEY:randomBytes(48).toString('base64url'),MCP_COOKIE_KEYS:JSON.stringify([randomBytes(48).toString('base64url')]),MCP_JWKS:JSON.stringify({keys:[signing]}),MCP_PRIVATE_KEY:randomBytes(32).toString('base64')}
 const configured=(p=profile,e={})=>{const raw=JSON.stringify(p);return {...env,MCP_HOSTED_PROFILE:raw,MCP_HOSTED_PROFILE_SHA256:digest(raw),...e}}
 return {profile,env,configured,cleanup:()=>{unlinkSync(ca);rmdirSync(root)}}
}
function refused(f,profile=f.profile,change={}){assert.throws(()=>hostedProfileConfig(f.configured(profile,change)),/^Error: MCP_HOSTED_PROFILE_CONFIGURATION_REFUSED$/)}
test('new hosted profile is OFF by default; full non-QA production configuration parses without connecting',()=>{
 assert.equal(hostedProfileConfig({}),null)
 assert.throws(()=>hostedProfileConfig({MCP_ENABLED:'true',MCP_DATA_MODE:'production'}),/MCP_HOSTED_PROFILE_REQUIRED/)
 assert.throws(()=>hostedProfileConfig({MCP_HOSTING_MODE:'hosted-profile-v2',MCP_ENABLED:'false',DATABASE_URL:'postgresql://public-unit@crm.invalid/db'}),/MCP_HOSTED_PROFILE_REQUIRED/)
 const f=fixture();try{const c=hostedProfileConfig(f.configured());assert.equal(c.hostedProfile,true);assert.equal(hostedProfileConfig(f.configured(f.profile,{TURBOPACK:'1'})).hostedProfile,true);assert.equal(hostedProfileConfig(f.configured(f.profile,{NEXT_PRIVATE_START_TIME:String(Date.now())})).hostedProfile,true);assert.equal(c.testTransport,false);assert.equal(c.origin,'https://pilot.public-unit.invalid');assert.equal(new URL(c.authUrl).searchParams.get('connection_limit'),'1');assert.equal(c.budget.servingCrm,4);assert.equal(c.budget.servingPrivate,4);assert.equal(c.budget.publisherConcurrent,0);assert.equal(hostedProfileConfig(f.configured(f.profile,{MCP_ENABLED:'false'})).enabled,false)}finally{f.cleanup()}
})
test('dedicated process refuses inherited app credentials, fallback, unknown inputs and purpose reuse',()=>{
 const f=fixture();try{
  const empty={JWT_SECRET:'',ADMIN_PASSWORD:'',RESEND_API_KEY:'',CLOUDINARY_CLOUD_NAME:'',CLOUDINARY_API_KEY:'',CLOUDINARY_API_SECRET:''};assert.equal(hostedProfileConfig(f.configured(f.profile,empty)).hostedProfile,true)
  for(const name of Object.keys(empty))refused(f,f.profile,{[name]:'nonempty-public-test-only'})
  for(const change of [{DATABASE_URL:f.env.MCP_ANALYTICS_DATABASE_URL},{DIRECT_URL:f.env.MCP_ANALYTICS_DATABASE_URL},{AWS_PRODUCTION_DB_PASSWORD:'public-test-only'},{VERCEL_PROD_SECRET:'public-test-only'},{NEXT_PRIVATE_PRODUCTION_DB_PASSWORD:'public-test-only'},{NEXT_PRIVATE_START_TIME:'not-a-timestamp'},{TURBOPACK:'0'},{TURBOPACK:'true'},{TURBOPACK_PRODUCTION_DB_PASSWORD:'public-test-only'},{UNKNOWN_APP_INPUT:''},{NODE_TLS_REJECT_UNAUTHORIZED:'0'},{MCP_HOSTED_INGRESS_KEY:f.env.MCP_HOSTED_SESSION_SECRET},{MCP_COOKIE_KEYS:JSON.stringify([f.env.MCP_HOSTED_SESSION_SECRET])},{SHARED_DEMO_BINDING:''}])refused(f,f.profile,change)
  const p=structuredClone(f.profile);p.pilots[0]={...p.pilots[0],organization:'synthetic-shared-demo',consentActorId:99999};refused(f,p)
 }finally{f.cleanup()}
})
test('topology/capacity is pinned, bounded across revisions and shared servers, and must remain current',()=>{
 const f=fixture();try{
  for(const mutate of [p=>delete p.capacity,p=>p.capacity.status='unknown',p=>p.capacity.admissionScope='one-revision',p=>p.capacity.instanceUnit='container',p=>p.capacity.hardMaxInstances=3,p=>p.capacity.crmAllocation=3,p=>p.capacity.privateAllocation=1,p=>p.capacity.privatePool=1,p=>p.capacity.expiresAt=new Date(Date.now()-1000).toISOString(),p=>p.capacity.deploymentId='dpl_unrelated001',p=>p.capacity.crmTargetHash='0'.repeat(64),p=>p.capacity.publisherInstances=1,p=>{p.capacity.crmServerMaxConnections=24;p.capacity.privateServerMaxConnections=24},p=>p.capacity.privateReservedConnections=4]){const p=structuredClone(f.profile);mutate(p);refused(f,p)}
  const c=structuredClone(f.profile);c.capacity.privateClusterHash=hostedClusterHash('2234567890123456789');c.capacity.crmServerMaxConnections=16;c.capacity.privateServerMaxConnections=16;assert.deepEqual(hostedCapacityBudget(c).publisherConcurrent,0)
 }finally{f.cleanup()}
})
test('strict CA, role, route, canonical issuer and callbacks cannot be substituted or made ambiguous',()=>{
 const f=fixture();try{
  for(const key of ['MCP_HOSTED_AUTH_DATABASE_URL','MCP_ANALYTICS_DATABASE_URL','MCP_PRIVATE_DATABASE_URL']){
   const good=new URL(f.env[key]);for(const edit of [u=>u.searchParams.append('sslmode','disable'),u=>u.searchParams.set('sslaccept','accept_invalid_certs'),u=>u.username='postgres',u=>u.hostname='127.1',u=>u.hostname='0x7f.1']){const u=new URL(good);edit(u);refused(f,f.profile,{[key]:u.href})}
  }
  for(const mutate of [p=>p.crm.authCaSha256='0'.repeat(64),p=>p.crm.routeHash='0'.repeat(64),p=>p.private.targetHash=p.crm.targetHash,p=>p.issuer='http://pilot.public-unit.invalid/api/legalhub',p=>p.issuer='https://legalhubcrm.com/api/legalhub',p=>p.issuer='https://www.legalhubcrm.com/api/legalhub',p=>p.issuer='https://[::1]/api/legalhub',p=>p.issuer+='?extra=1',p=>p.clients[0].redirect_uris=['https://other.invalid/callback'],p=>p.crm.authRole=p.crm.readerRole]){const p=structuredClone(f.profile);mutate(p);refused(f,p)}
  refused(f,f.profile,{MCP_HOSTED_TEST_TRANSPORT_SECRET:randomBytes(48).toString('base64url')})
 }finally{f.cleanup()}
})

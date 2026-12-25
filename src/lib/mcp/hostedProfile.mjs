import {createHash} from 'node:crypto'
import {readFileSync,realpathSync,lstatSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {isIP} from 'node:net'
import {z} from 'zod'
import {unambiguousDatabaseUrl} from './databaseUrlPolicy.mjs'
import packagedBuildIdentity from './generatedBuildIdentity.mjs'
import {applicationBuildIdentityDocument} from './applicationBuildIdentity.mjs'
import {installationCredentialScopeDocument,resolveHostedInstallation} from './hostedInstallation.mjs'

export const HOSTED_PROFILE_MODE='dedicated-readonly-v1'
export const HOSTED_DEAD_DATABASE_URL='postgresql://synthetic@127.0.0.1:1/never_connect'
export const physicalTargetHash=(name,databaseOid,clusterIdentity)=>createHash('sha256').update([clusterIdentity,databaseOid,name].join('|')).digest('hex')
export const hostedClusterHash=cluster=>createHash('sha256').update(cluster).digest('hex')
export const hostedRouteHash=raw=>{const u=new URL(raw);return createHash('sha256').update([u.hostname,u.port||'5432',u.pathname].join('|')).digest('hex')}
export const hostedTransportRouteHash=(raw,transport)=>{if(!transport||transport.kind==='direct')return hostedRouteHash(raw);const u=new URL(raw);return createHash('sha256').update([u.hostname,u.port||'5432',u.pathname,'supavisor-session',transport.projectRef].join('|')).digest('hex')}
const digest=z.string().regex(/^[a-f0-9]{64}$/),role=z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,62}$/),reference=z.string().min(8).max(160),pool=z.number().int().min(1).max(2),limit=z.number().int().min(1).max(64)
const client=z.strictObject({client_id:z.string().min(8).max(128),redirect_uris:z.array(z.url()).min(1).max(3),response_types:z.tuple([z.literal('code')]),grant_types:z.tuple([z.literal('authorization_code'),z.literal('refresh_token')]),token_endpoint_auth_method:z.literal('none')})
export const hostedProfileSchema=z.strictObject({
  version:z.literal(2),issuer:z.url(),projectId:reference,deploymentId:reference,environment:z.enum(['preview','production']),sharedDemoBindingSha256:digest,
  ingress:z.strictObject({kind:z.literal('vercel'),projectId:reference,environment:z.enum(['preview','production']),deploymentId:reference}),
  crm:z.strictObject({targetHash:digest,routeHash:digest,authRole:role,readerRole:role,authCaSha256:digest,readerCaSha256:digest}),
  private:z.strictObject({targetHash:digest,routeHash:digest,role,caSha256:digest}),publisher:z.strictObject({role}),
  pilots:z.array(z.strictObject({organization:z.string().min(1).max(80),consentActorId:z.number().int().positive(),consentReference:reference,releaseHash:digest})).min(1).max(5),clients:z.array(client).length(2),
  capacity:z.strictObject({status:z.literal('verified'),mechanism:z.literal('hard-instance-admission-v1'),admissionScope:z.literal('credential-set-all-revisions'),instanceUnit:z.literal('node-runtime-isolate'),reference,verifiedAt:z.iso.datetime(),expiresAt:z.iso.datetime(),projectId:reference,deploymentId:reference,
    hardMaxInstances:z.number().int().min(1).max(16),authPool:pool,readerPool:pool,privatePool:z.literal(2),publisherPool:z.literal(1),publisherInstances:z.literal(0),
    crmAllocation:limit,privateAllocation:limit,crmServerMaxConnections:z.number().int().min(4).max(100000),privateServerMaxConnections:z.number().int().min(4).max(100000),
    authRoleLimit:limit,readerRoleLimit:limit,privateRoleLimit:limit,publisherRoleLimit:z.literal(1),crmClusterHash:digest,privateClusterHash:digest,crmTargetHash:digest,privateTargetHash:digest,crmRouteHash:digest,privateRouteHash:digest,crmReservedConnections:z.number().int().min(0).max(100000),privateReservedConnections:z.number().int().min(0).max(100000),crmHeadroom:z.number().int().min(1).max(100000),privateHeadroom:z.number().int().min(1).max(100000)})
})
const directTransport=z.strictObject({kind:z.literal('direct'),username:role})
const sessionTransport=z.strictObject({kind:z.literal('supavisor-session'),username:z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,62}\.[a-z0-9]{20}$/),projectRef:z.string().regex(/^[a-z0-9]{20}$/)})
const transport=z.discriminatedUnion('kind',[directTransport,sessionTransport])
export const hostedProfileV3Schema=hostedProfileSchema.extend({version:z.literal(3),crm:hostedProfileSchema.shape.crm.extend({authTransport:transport,readerTransport:transport}),private:hostedProfileSchema.shape.private.extend({transport})})
export const hostedProfileV4Schema=hostedProfileV3Schema.omit({deploymentId:true}).extend({version:z.literal(4),pilots:hostedProfileSchema.shape.pilots.length(1),ingress:hostedProfileSchema.shape.ingress.omit({deploymentId:true}),capacity:hostedProfileSchema.shape.capacity.omit({deploymentId:true}).extend({bindingKind:z.literal('project-credential-set-v1'),credentialScopeSha256:digest})})
const knownAppInputs=new Set(['DATABASE_URL','DIRECT_URL','SHARED_DEMO_BINDING','MCP_ENABLED','MCP_HOSTING_MODE','MCP_DATA_MODE','MCP_HOSTED_PROFILE_MODE','MCP_HOSTED_PROFILE','MCP_HOSTED_PROFILE_SHA256','MCP_HOSTED_AUTH_DATABASE_URL','MCP_ANALYTICS_DATABASE_URL','MCP_PRIVATE_DATABASE_URL','MCP_HOSTED_SESSION_SECRET','MCP_HOSTED_INGRESS_KEY','MCP_HOSTED_TEST_TRANSPORT_SECRET','MCP_HOSTED_TEST_ROOT','MCP_COOKIE_KEYS','MCP_JWKS','MCP_PRIVATE_KEY','MCP_BUILD_BINDING_MODE','MCP_BUILD_BINDING_PROJECT_ID','MCP_BUILD_BINDING_ENVIRONMENT','MCP_BUILD_BINDING_SOURCE_COMMIT','MCP_BUILD_BINDING_POLICY_SHA256'])
const inertAppInputs=new Set(['JWT_SECRET','ADMIN_PASSWORD','RESEND_API_KEY','CLOUDINARY_CLOUD_NAME','CLOUDINARY_API_KEY','CLOUDINARY_API_SECRET','STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET','QSTASH_TOKEN','CRON_SECRET','TELEGRAM_BOT_TOKEN','CONTACT_EMAIL_TO','CONTACT_EMAIL_FROM','ADMIN_EMAIL'])
const osInputs=new Set(['PATH','PATHEXT','SYSTEMROOT','WINDIR','TEMP','TMP','LOCALAPPDATA','APPDATA','USERPROFILE','HOME','HOMEDRIVE','HOMEPATH','COMSPEC','OS','USERNAME','USER','LOGNAME','SHELL','LANG','LC_ALL','TZ','PWD','OLDPWD','SHLVL','_','TERM','COLORTERM','FORCE_COLOR','NO_COLOR','PORT','HOSTNAME','NODE_ENV','NODE_EXTRA_CA_CERTS','NEXT_RUNTIME','NEXT_PHASE','NEXT_TELEMETRY_DISABLED','NEXT_DEPLOYMENT_ID','CI','CONTINUOUS_INTEGRATION','VERCEL','VERCEL_ENV','VERCEL_PROJECT_ID','VERCEL_DEPLOYMENT_ID','VERCEL_URL','VERCEL_REGION','VERCEL_PROJECT_PRODUCTION_URL','VERCEL_BRANCH_URL','VERCEL_GIT_COMMIT_SHA','VERCEL_TARGET_ENV','AWS_REGION','AWS_DEFAULT_REGION','AWS_LAMBDA_FUNCTION_NAME','AWS_LAMBDA_FUNCTION_VERSION','AWS_LAMBDA_FUNCTION_MEMORY_SIZE','AWS_LAMBDA_LOG_GROUP_NAME','AWS_LAMBDA_LOG_STREAM_NAME','AWS_EXECUTION_ENV','LAMBDA_TASK_ROOT','LAMBDA_RUNTIME_DIR','__NEXT_PRIVATE_ORIGIN','__NEXT_PRIVATE_PREBUNDLED_REACT','__NEXT_PRIVATE_STANDALONE_CONFIG','__NEXT_PRIVATE_RUNTIME_TYPE','NEXT_PRIVATE_TEST_MODE','NEXT_PRIVATE_START_TIME','TURBOPACK'])
export function assertHostedInputFence(env){
  const buildNames=['MCP_BUILD_BINDING_MODE','MCP_BUILD_BINDING_PROJECT_ID','MCP_BUILD_BINDING_ENVIRONMENT','MCP_BUILD_BINDING_SOURCE_COMMIT','MCP_BUILD_BINDING_POLICY_SHA256']
  if(buildNames.some(name=>env[name]!==undefined)&&(env.MCP_BUILD_BINDING_MODE!=='vercel-hosted-v1'||!/^prj_[A-Za-z0-9]{8,80}$/.test(env.MCP_BUILD_BINDING_PROJECT_ID||'')||!['preview','production'].includes(env.MCP_BUILD_BINDING_ENVIRONMENT)||!/^[a-f0-9]{40}$/.test(env.MCP_BUILD_BINDING_SOURCE_COMMIT||'')||!/^[a-f0-9]{64}$/.test(env.MCP_BUILD_BINDING_POLICY_SHA256||'')))throw Error('MCP_HOSTED_INPUT_REFUSED')
  // Built Next16.5.3 Turbopack runtimes set this exact structural marker.
  if(env.TURBOPACK!==undefined&&env.TURBOPACK!=='1')throw Error('MCP_HOSTED_INPUT_REFUSED')
  // Next16.5.3 bin/next and cli/next-start set this structural timing input
  // to Date.now().toString(); it is not an application credential namespace.
  if(env.NEXT_PRIVATE_START_TIME!==undefined&&(!/^[0-9]{1,16}$/.test(env.NEXT_PRIVATE_START_TIME)||!Number.isSafeInteger(Number(env.NEXT_PRIVATE_START_TIME))))throw Error('MCP_HOSTED_INPUT_REFUSED')
  if(env.DATABASE_URL!==HOSTED_DEAD_DATABASE_URL||env.DIRECT_URL&&env.DIRECT_URL!==HOSTED_DEAD_DATABASE_URL||env.JWT_SECRET||env.DEBUG||env.RUST_LOG||env.PRISMA_QUERY_ENGINE_LOG_LEVEL||env.NODE_OPTIONS||env.NODE_TLS_REJECT_UNAUTHORIZED)throw Error('MCP_HOSTED_INPUT_REFUSED')
  for(const name of Object.keys(env))if(inertAppInputs.has(name)){if(env[name])throw Error('MCP_HOSTED_INPUT_REFUSED')}else if(!knownAppInputs.has(name)&&!osInputs.has(name.toUpperCase()))throw Error('MCP_HOSTED_INPUT_REFUSED')
  for(const key of ['MCP_HOSTED_SESSION_SECRET','MCP_HOSTED_INGRESS_KEY'])if(typeof env[key]!=='string'||env[key].length<48)throw Error('MCP_HOSTED_INPUT_REFUSED')
  if(env.MCP_HOSTED_SESSION_SECRET===env.MCP_HOSTED_INGRESS_KEY||env.MCP_HOSTED_TEST_TRANSPORT_SECRET&&(env.MCP_HOSTED_TEST_TRANSPORT_SECRET===env.MCP_HOSTED_SESSION_SECRET||env.MCP_HOSTED_TEST_TRANSPORT_SECRET===env.MCP_HOSTED_INGRESS_KEY))throw Error('MCP_HOSTED_INPUT_REFUSED')
}
export function strictUrl(raw,expectedRole,caHash,test,transport){
  const u=unambiguousDatabaseUrl(raw||'')
  let expectedUsername=expectedRole
  if(transport){
    if(transport.kind==='direct'){
      if(transport.username!==expectedRole||u.hostname.endsWith('.pooler.supabase.com')||!test&&(u.port||'5432')!=='5432')throw Error('direct transport')
    }else if(transport.kind==='supavisor-session'){
      if(test||transport.username!==expectedRole+'.'+transport.projectRef||!u.hostname.endsWith('.pooler.supabase.com')||(u.port||'5432')!=='5432')throw Error('session transport')
    }else throw Error('transport')
    expectedUsername=transport.username
  }
  if(u.hash||!u.password||decodeURIComponent(u.username)!==expectedUsername||u.searchParams.get('sslmode')!=='require'||u.searchParams.get('sslaccept')!=='strict'||!u.searchParams.get('sslcert')||[...u.searchParams.keys()].some(k=>!['sslmode','sslaccept','sslcert','connection_limit','connect_timeout','pool_timeout','socket_timeout'].includes(k)))throw Error('url')
  if(test){if(u.hostname!=='127.0.0.1'||Number(u.port)<=1024||u.port==='5432'||!['/analytics_qa','/hosting_private_qa'].includes(u.pathname))throw Error('fixture')}
  else if(['localhost','127.0.0.1','::1'].includes(u.hostname)||isIP(u.hostname)||! /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/.test(u.hostname)||!u.pathname||u.pathname==='/')throw Error('remote')
  const ca=readFileSync(realpathSync(u.searchParams.get('sslcert')))
  if(createHash('sha256').update(ca).digest('hex')!==caHash)throw Error('CA')
  return u
}
export function boundedHostedUrl(raw,connections){const u=new URL(raw);for(const [k,v] of Object.entries({connection_limit:String(connections),connect_timeout:'5',pool_timeout:'5',socket_timeout:'5'}))u.searchParams.set(k,v);return u.href}
export function hostedCapacityBudget(profile,now=Date.now()){
  const c=profile.capacity,verified=Date.parse(c.verifiedAt),expires=Date.parse(c.expiresAt)
  if(!Number.isFinite(verified)||!Number.isFinite(expires)||verified>now+30000||expires<=now||expires<=verified||expires-verified>86400000||c.projectId!==profile.projectId||profile.version!==4&&c.deploymentId!==profile.deploymentId)throw Error('capacity')
  if(profile.version===4&&(Object.hasOwn(c,'deploymentId')||c.bindingKind!=='project-credential-set-v1'||createHash('sha256').update(installationCredentialScopeDocument(profile)).digest('hex')!==c.credentialScopeSha256))throw Error('credential capacity binding')
  const servingCrm=c.hardMaxInstances*(c.authPool+c.readerPool),servingPrivate=c.hardMaxInstances*c.privatePool,crm=Math.max(servingCrm,1),priv=Math.max(servingPrivate,1)
  if(c.crmAllocation<crm||c.privateAllocation<priv||c.crmAllocation>=c.crmServerMaxConnections||c.privateAllocation>=c.privateServerMaxConnections||c.authRoleLimit!==c.hardMaxInstances*c.authPool||c.readerRoleLimit!==c.hardMaxInstances*c.readerPool||c.privateRoleLimit!==c.hardMaxInstances*c.privatePool)throw Error('capacity')
  if(c.crmTargetHash!==profile.crm.targetHash||c.privateTargetHash!==profile.private.targetHash||c.crmRouteHash!==profile.crm.routeHash||c.privateRouteHash!==profile.private.routeHash)throw Error('capacity binding')
  if(c.crmClusterHash===c.privateClusterHash){if(c.crmServerMaxConnections!==c.privateServerMaxConnections||c.crmReservedConnections!==c.privateReservedConnections||c.crmAllocation+c.privateAllocation+c.crmHeadroom+c.privateHeadroom>c.crmServerMaxConnections-c.crmReservedConnections)throw Error('cluster capacity')}
  else if(c.crmAllocation+c.crmHeadroom>c.crmServerMaxConnections-c.crmReservedConnections||c.privateAllocation+c.privateHeadroom>c.privateServerMaxConnections-c.privateReservedConnections)throw Error('cluster capacity')
  return {servingCrm,servingPrivate,publishingCrm:1,publishingPrivate:1,crm,private:priv,publisherConcurrent:0}
}
export function hostedProfileConfig(env=process.env,now=Date.now(),buildIdentity=packagedBuildIdentity){
  if(!env.MCP_HOSTED_PROFILE_MODE){if(env.MCP_HOSTING_MODE==='hosted-profile-v2'||env.MCP_ENABLED==='true'&&env.MCP_DATA_MODE==='production')throw Error('MCP_HOSTED_PROFILE_REQUIRED');return null}
  try{
    if(env.MCP_HOSTED_PROFILE_MODE!==HOSTED_PROFILE_MODE||env.MCP_HOSTING_MODE!=='hosted-profile-v2')throw Error('mode')
    assertHostedInputFence(env)
    const raw=env.MCP_HOSTED_PROFILE||''
    if(Buffer.byteLength(raw)>24576||createHash('sha256').update(raw).digest('hex')!==env.MCP_HOSTED_PROFILE_SHA256)throw Error('profile')
    const decoded=JSON.parse(raw),parsed=decoded?.version===4?hostedProfileV4Schema.parse(decoded):decoded?.version===3?hostedProfileV3Schema.parse(decoded):hostedProfileSchema.parse(decoded),testTransport=Boolean(env.MCP_HOSTED_TEST_TRANSPORT_SECRET)
    let profile=parsed
    if(parsed.version===4){
      if(testTransport)throw Error('v4 actual build required')
      const built=applicationBuildIdentityDocument(buildIdentity,env,env.MCP_HOSTED_PROFILE_SHA256)
      if(createHash('sha256').update(built.json).digest('hex')!==built.sha256)throw Error('build identity')
      profile=resolveHostedInstallation(parsed,built,now)
    }
    const issuer=new URL(profile.issuer)
    if(profile.crm.targetHash===profile.private.targetHash||profile.crm.routeHash===profile.private.routeHash||new Set([profile.crm.authRole,profile.crm.readerRole,profile.private.role,profile.publisher.role]).size!==4||new Set(profile.pilots.map(p=>p.organization)).size!==profile.pilots.length||new Set(profile.clients.map(c=>c.client_id)).size!==2)throw Error('binding')
    if(issuer.protocol!=='https:'||['legalhubcrm.com','www.legalhubcrm.com'].includes(issuer.hostname)||issuer.username||issuer.password||issuer.pathname!=='/api/legalhub'||issuer.search||issuer.hash||profile.issuer!==issuer.origin+'/api/legalhub')throw Error('issuer')
    if(profile.ingress.projectId!==profile.projectId||profile.ingress.deploymentId!==profile.deploymentId||profile.ingress.environment!==profile.environment)throw Error('ingress')
    if(!/^[A-Za-z0-9_-]{1,80}:[1-9][0-9]*$/.test(env.SHARED_DEMO_BINDING||'')||profile.pilots.some(p=>p.organization+':'+p.consentActorId===env.SHARED_DEMO_BINDING)||createHash('sha256').update(env.SHARED_DEMO_BINDING||'').digest('hex')!==profile.sharedDemoBindingSha256)throw Error('demo binding')
    const budget=hostedCapacityBudget(profile,now)
    if(testTransport){
      if(env.VERCEL||env.MCP_DATA_MODE!=='synthetic'||env.MCP_HOSTED_TEST_TRANSPORT_SECRET.length<48||issuer.hostname!=='127.0.0.1'||Number(issuer.port)<=1024||!env.MCP_HOSTED_TEST_ROOT)throw Error('test transport')
      const root=realpathSync(env.MCP_HOSTED_TEST_ROOT)
      if(resolve(root)!==resolve(env.MCP_HOSTED_TEST_ROOT)||lstatSync(root).isSymbolicLink()||readFileSync(join(root,'HOSTED_PROFILE_SYNTHETIC_8027132641'),'utf8')!=='hosted-profile-synthetic-only-v1')throw Error('test marker')
      if(env.NODE_EXTRA_CA_CERTS&&realpathSync(env.NODE_EXTRA_CA_CERTS)!==realpathSync(join(root,'ca.crt')))throw Error('trust')
    }else{
      const built=applicationBuildIdentityDocument(buildIdentity,env,env.MCP_HOSTED_PROFILE_SHA256)
      if(createHash('sha256').update(built.json).digest('hex')!==built.sha256)throw Error('build identity')
      if(env.MCP_DATA_MODE!=='production'||env.VERCEL!=='1'||env.VERCEL_PROJECT_ID!==profile.projectId||env.VERCEL_ENV!==profile.environment||env.VERCEL_DEPLOYMENT_ID!==profile.deploymentId||env.MCP_HOSTED_TEST_ROOT||env.NODE_EXTRA_CA_CERTS||['127.0.0.1','localhost','::1'].includes(issuer.hostname)||isIP(issuer.hostname)||! /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/.test(issuer.hostname))throw Error('hosted transport')
    }
    const authTransport=profile.version>=3?profile.crm.authTransport:undefined,readerTransport=profile.version>=3?profile.crm.readerTransport:undefined,privateTransport=profile.version>=3?profile.private.transport:undefined
    const auth=strictUrl(env.MCP_HOSTED_AUTH_DATABASE_URL,profile.crm.authRole,profile.crm.authCaSha256,testTransport,authTransport),crm=strictUrl(env.MCP_ANALYTICS_DATABASE_URL,profile.crm.readerRole,profile.crm.readerCaSha256,testTransport,readerTransport),priv=strictUrl(env.MCP_PRIVATE_DATABASE_URL,profile.private.role,profile.private.caSha256,testTransport,privateTransport)
    if(hostedTransportRouteHash(auth.href,authTransport)!==profile.crm.routeHash||hostedTransportRouteHash(crm.href,readerTransport)!==profile.crm.routeHash||hostedTransportRouteHash(priv.href,privateTransport)!==profile.private.routeHash)throw Error('routing')
    if(testTransport&&(auth.pathname!=='/analytics_qa'||crm.pathname!=='/analytics_qa'||priv.pathname!=='/hosting_private_qa'))throw Error('fixture targets')
    const callbacks=['https://chatgpt.com/connector_platform_oauth_redirect','https://claude.ai/api/mcp/auth_callback']
    if(callbacks.some(uri=>!profile.clients.some(c=>c.redirect_uris.includes(uri))))throw Error('callback pair')
    if(profile.clients.some(c=>c.redirect_uris.some(uri=>{const u=new URL(uri);return !callbacks.includes(uri)&&!(testTransport&&u.protocol==='https:'&&u.hostname==='127.0.0.1'&&Number(u.port)>1024&&u.pathname==='/callback'&&!u.search&&!u.hash)})))throw Error('callback')
    if(!testTransport&&profile.clients.some(c=>c.redirect_uris.length!==1))throw Error('callback')
    const cookieKeys=JSON.parse(env.MCP_COOKIE_KEYS||'null'),jwks=JSON.parse(env.MCP_JWKS||'null'),privateKey=env.MCP_PRIVATE_KEY
    if(!Array.isArray(cookieKeys)||cookieKeys.some(k=>[env.MCP_HOSTED_SESSION_SECRET,env.MCP_HOSTED_INGRESS_KEY,env.MCP_HOSTED_TEST_TRANSPORT_SECRET].filter(Boolean).includes(k))||!cookieKeys.length||cookieKeys.length>3||cookieKeys.some(k=>typeof k!=='string'||k.length<32)||!jwks?.keys?.length||jwks.keys.length>3||jwks.keys.some(k=>k.kty!=='RSA'||k.alg!=='RS256'||typeof k.d!=='string'||typeof k.kid!=='string'||Buffer.from(k.n||'','base64url').length<256)||Buffer.from(privateKey||'','base64').length!==32||Buffer.from(privateKey,'base64').toString('base64')!==privateKey)throw Error('keys')
    const manifest={...profile,version:1,crmRole:profile.crm.readerRole,privateRole:profile.private.role,crmBinding:hostedTransportRouteHash(crm.href,readerTransport),privateBinding:hostedTransportRouteHash(priv.href,privateTransport)}
    return {hostedProfile:/** @type {true} */(true),profileDigest:env.MCP_HOSTED_PROFILE_SHA256,profile,manifest,enabled:env.MCP_ENABLED==='true',testTransport,localQa:false,localTls:false,issuer:profile.issuer,origin:issuer.origin,host:issuer.host,authRole:profile.crm.authRole,crmRole:profile.crm.readerRole,privateRole:profile.private.role,authUrl:boundedHostedUrl(auth.href,profile.capacity.authPool),crmUrl:boundedHostedUrl(crm.href,profile.capacity.readerPool),privateUrl:boundedHostedUrl(priv.href,profile.capacity.privatePool),cookieKeys,jwks,privateKey,budget}
  }catch{throw Error('MCP_HOSTED_PROFILE_CONFIGURATION_REFUSED')}
}

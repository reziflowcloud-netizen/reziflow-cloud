import {platformNames,requestMetadata,launcherNames} from './platform.mjs'
import {createHash,createPublicKey,verify} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {physicalTargetHash} from '../src/lib/mcp/hostedProfile.mjs'
import {z} from 'zod'
import {scopeOf,digest,deny} from './protocol.mjs'

// Compiled constants. A source import and an unprovisioned release fail closed.
const roots=typeof __PILOT_ANCHORS__==='undefined'?null:__PILOT_ANCHORS__
const test=typeof __PILOT_TEST__!=='undefined'&&__PILOT_TEST__
const verified=new WeakMap()
const hash=z.string().regex(/^[a-f0-9]{64}$/)
const id=z.string().regex(/^[1-9][0-9]*$/)
const role=z.strictObject({id,name:z.string().min(1).max(63)})
const ref=z.string().regex(/^[A-Za-z0-9._:-]{8,160}$/)
const target=z.strictObject({system:id,database:z.string().min(1),databaseOid:id,
  runtime:role,publisher:role,manager:role,grantor:role})
const stamps={issued:z.number().int().positive(),mode:z.literal(test?'isolated-test':'approved-release')}
const versions=z.strictObject({privateUrl:ref,encryption:ref,signing:ref,authority:ref,cookies:ref,jwks:ref})
const release=z.strictObject({...stamps,project:ref,deployment:ref,source:z.string().regex(/^[a-f0-9]{40}$/),
  build:hash,scope:hash,policy:z.literal('TestRezidents.private.v1'),tenant:z.literal('synthetic-only'),
  clientOrder:z.tuple([z.literal('ChatGPT'),z.literal('Claude')]),minimumCell:z.literal(5),
  approvedRelease:hash,inputs:hash,versions,target})
const custody=z.strictObject({...stamps,releaseDigest:hash,versions,bindings:hash,environment:hash,
  effectiveRole:role,crmAuthority:role,crmTarget:hash,crmDb:z.strictObject({name:z.string().min(1),oid:id,cluster:id}),crmBuild:hash,crmInputs:hash,
  privateOnly:z.literal(true),privilegedMaterial:z.literal(false),sharedCredentials:z.literal(false),
  controlPlaneOnly:z.literal(true),noAdminRetrieval:z.literal(true),personalAdmin:z.literal(true)})
const fresh=p=>{
  const now=Date.now()
  if(p.issued>now)deny()
}
function check(packet,key,schema){
  if(typeof packet?.body!=='string'||packet.body.length>16384||
     !verify(null,Buffer.from(packet.body),key,Buffer.from(packet.signature,'base64url')))deny()
  const p=schema.parse(JSON.parse(packet.body))
  fresh(p)
  return p
}
export function buildDigest(){
  return createHash('sha256').update(readFileSync(new URL(import.meta.url)))
    .update(readFileSync(new URL('./package.json',import.meta.url)))
    .update(readFileSync(new URL('./generated-private/schema.prisma',import.meta.url))).digest('hex')
}
const baseNames=['SSL_CERT_FILE','SSL_CERT_DIR','HOME','NODE_ENV','PATH','NODE_EXTRA_CA_CERTS','NEXT_TELEMETRY_DISABLED']
const liveNames=['MCP_ENABLED','MCP_SERVING_CONFIG','VERCEL','VERCEL_ENV','VERCEL_PROJECT_ID','VERCEL_DEPLOYMENT_ID','VERCEL_REGION',
  'VERCEL_TARGET_ENV','VERCEL_URL','VERCEL_BRANCH_URL','VERCEL_PROJECT_PRODUCTION_URL','VERCEL_PROJECT_NAME',
  ...platformNames,...requestMetadata]
function environment(){
  const names=Object.keys(process.env).sort()
  if(names.some(k=>!baseNames.includes(k)&&!liveNames.includes(k)&&!launcherNames().includes(k)))deny()
  return digest(names.filter(k=>!requestMetadata.includes(k)).map(k=>[k,k==='MCP_SERVING_CONFIG'?'signed-config':process.env[k]]))
}

export function deliveryIdentity(){
  const {VERCEL_PROJECT_ID:project,VERCEL_DEPLOYMENT_ID:deployment}=process.env
  if(!roots||!ref.safeParse(project).success||!ref.safeParse(deployment).success||
    (test?(process.env.VERCEL||project!=='isolated-project'||deployment!=='isolated-mcp'):process.env.VERCEL!=='1'))deny()
  environment()
  return {project,deployment}
}
export function approve(input){
  if(!roots||input.policy!=='TestRezidents.private.v1'||input.config.pilot!=='TestRezidents')deny()
  const {config:c,attestation,policy,proof,versions:refs,privateUrl,encryption,signing,authority,cookies,jwks,...extra}=input
  if(Object.keys(extra).length||new Set(Object.values(versions.parse(refs))).size!==6)deny()
  const keys=[roots.release,roots.custody,signing,authority].map(k=>createPublicKey(k))
  if(keys.some(k=>k.asymmetricKeyType!=='ed25519')||new Set(keys.map(k=>k.export({format:'der',type:'spki'}).toString('hex'))).size!==4)deny()
  const a=check(proof.release,keys[0],release)
  const b=check(proof.custody,keys[1],custody)
  if(!test||process.env.MCP_SERVING_CONFIG!==undefined){
    const {project,deployment}=deliveryIdentity()
    if((process.env.VERCEL_GIT_COMMIT_SHA&&a.source!==process.env.VERCEL_GIT_COMMIT_SHA)||a.project!==project||a.deployment!==deployment)deny()
  }
  const t=a.target
  if(new Set([t.manager.id,t.grantor.id,t.runtime.id,t.publisher.id]).size!==4||
     a.build!==buildDigest()||a.scope!==scopeOf(c)||a.approvedRelease!==c.release||
     a.inputs!==digest([c,attestation,policy])||digest(a.versions)!==digest(b.versions)||
     digest(a.versions)!==digest(versions.parse(refs))||b.releaseDigest!==digest(proof.release.body)||
     b.bindings!==digest([privateUrl,encryption,signing,authority,cookies,jwks])||
     b.environment!==environment()||digest(b.effectiveRole)!==digest(t.runtime)||
     b.crmDb.cluster===t.system||physicalTargetHash(b.crmDb.name,b.crmDb.oid,b.crmDb.cluster)!==b.crmTarget||
     b.crmTarget===attestation.profile.private.targetHash||b.crmBuild===a.build||
     [t.manager.name,t.grantor.name,t.runtime.name,t.publisher.name].includes(b.crmAuthority.name)||
     cookies.length!==1||cookies[0]===encryption||Buffer.from(encryption,'base64').length!==32||
     jwks.keys.length!==1||jwks.keys[0].kty!=='RSA'||!jwks.keys[0].d||
     t.runtime.name!==attestation.privateRole||t.publisher.name!==attestation.profile.publisher.role)deny()
  if(test){
    if(process.env.VERCEL||new URL(privateUrl).hostname!=='127.0.0.1'||
      c.issuer!=='https://127.0.0.1:3443/api/legalhub'||c.crmOrigin!=='https://localhost:3444'||
      c.authorityOrigin!=='https://localhost:3446')deny()
  }else if(process.env.VERCEL!=='1'||a.project!==process.env.VERCEL_PROJECT_ID||
    a.deployment!==process.env.VERCEL_DEPLOYMENT_ID||process.env.MCP_ENABLED!=='true')deny()
  const witness=digest([b.crmAuthority.id,b.crmAuthority.name,b.crmDb.name,b.crmDb.oid,b.crmBuild,b.crmInputs])
  // During alias propagation the previous authority can still validate #91
  // sessions. Only its exact deployed bytes with the same keys, DB and role
  // qualify. It has no /current route. Never retry a failed decision.
  const prior=digest([b.crmAuthority.id,b.crmAuthority.name,b.crmDb.name,b.crmDb.oid,
    'b7846b6197100c3f74e2dda49416c90eefef36f3ea7b3efe867f9352d29a6d80',b.crmInputs])
  const transition=value=>!test&&c.current==='TestRezidents.current.v1'&&
    Date.now()<a.issued+3600000&&value===prior
  const ticket=Object.freeze({witness,transition,assertFresh(){fresh(a);fresh(b);if(environment()!==b.environment)deny()}})
  verified.set(ticket,t)
  return ticket
}

// Check the two workload roles in both directions. The trusted administrator
// may have unrelated managed edges. They must never be reachable by either role.
export async function assertPilotGraph(tx,ticket,config){
  const t=verified.get(ticket)
  if(!t||t.runtime.name!==config.profile.private.role||t.publisher.name!==config.profile.publisher.role||
    config.profile.capacity.privateRoleLimit!==2)deny()
  ticket.assertFresh()
  const [row]=await tx.$queryRaw`
    SELECT current_user=session_user AND current_user=r.rolname AND d.datname=current_database()
      AND d.datname=${t.database} AND d.oid::text=${t.databaseOid}
      AND (SELECT system_identifier::text FROM pg_control_system())=${t.system}
      AND a.rolname=${t.manager.name} AND a.rolcreaterole AND a.rolcanlogin AND NOT a.rolsuper
      AND a.rolbypassrls AND g.rolname=${t.grantor.name} AND g.rolsuper
      AND r.rolname=${t.runtime.name} AND p.rolname=${t.publisher.name}
      AND NOT EXISTS(SELECT FROM pg_auth_members WHERE member IN (r.oid,p.oid))
      AND (SELECT count(*) FROM pg_auth_members WHERE roleid IN (r.oid,p.oid))=2
      AND (SELECT count(DISTINCT roleid) FROM pg_auth_members WHERE roleid IN (r.oid,p.oid)
          AND member=a.oid AND grantor=g.oid AND admin_option AND NOT set_option AND NOT inherit_option)=2
      AND NOT EXISTS(SELECT FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace
        WHERE n.nspname IN ('analytics_private','mcp_private') AND f.prosecdef
          AND (has_function_privilege(r.oid,f.oid,'EXECUTE') OR has_function_privilege(p.oid,f.oid,'EXECUTE'))) AS ok
    FROM pg_database d,pg_roles a,pg_roles g,pg_roles r,pg_roles p
    WHERE d.datname=current_database() AND a.oid::text=${t.manager.id} AND g.oid::text=${t.grantor.id}
      AND r.oid::text=${t.runtime.id} AND p.oid::text=${t.publisher.id}`
  if(row?.ok!==true)deny()
}

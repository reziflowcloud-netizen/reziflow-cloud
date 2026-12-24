import {readFileSync} from 'node:fs'
import {createHash,sign,randomUUID} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {scopeOf,digest} from '../../serving/protocol.mjs'
export const env={SSL_CERT_FILE:'/etc/ssl/certs/ca-certificates.crt',SSL_CERT_DIR:'/etc/ssl/certs',PATH:'/usr/bin:/bin',HOME:'/nonexistent',NEXT_TELEMETRY_DISABLED:'1',NODE_ENV:'production',
  NODE_EXTRA_CA_CERTS:resolve('tests/durable/public-ca.crt')}
const environment=digest(Object.entries(env).sort(([a],[b])=>a<b?-1:1))
let target
const receipt=(key,statement)=>{
  const body=JSON.stringify(statement)
  const signature=sign(null,Buffer.from(body),readFileSync(process.env.CONTROL_ROOT+'/'+key)).toString('base64url')
  return {body,signature}
}
const artifact=dir=>createHash('sha256').update(readFileSync(dir+'/index.mjs'))
  .update(readFileSync(dir+'/package.json')).update(readFileSync(dir+'/generated-private/schema.prisma')).digest('hex')

export async function prepare(boot,owner){
  await owner.$executeRawUnsafe('GRANT fixture_runtime, fixture_publisher TO dedicated_controller WITH ADMIN TRUE, INHERIT FALSE, SET FALSE')
  await owner.$executeRawUnsafe('GRANT extra_login TO dedicated_controller WITH ADMIN TRUE, INHERIT FALSE, SET FALSE')
  const [meta]=await owner.$queryRaw`SELECT system_identifier::text AS system,current_database() AS database,
    d.oid::text AS "databaseOid" FROM pg_control_system(),pg_database d WHERE d.datname=current_database()`
  const roles=await owner.$queryRaw`SELECT oid::text AS id,rolname::text AS name FROM pg_roles`
  const role=name=>roles.find(r=>r.name===name)
  target={...meta,runtime:role('fixture_runtime'),publisher:role('fixture_publisher'),
    manager:role('dedicated_controller'),grantor:role('synthetic')}
  boot.policy='TestRezidents.private.v1'
  boot.versions=Object.fromEntries(['privateUrl','encryption','signing','authority','cookies','jwks'].map(k=>[k,randomUUID()]))
}
export async function provision(input,change={},override={}){
  const {config,attestation,policy,versions,privateUrl,encryption,signing,authority,cookies,jwks}=input
  const dir=input.revision===2?'replacement':'mcp'
  const stamps={issued:Date.now(),expires:Date.now()+120000,mode:'isolated-test'}
  const release=receipt('release',{...stamps,project:'isolated-project',deployment:'isolated-'+dir,
    source:process.env.REVIEWED_HEAD,build:artifact('serving/out/'+dir),scope:scopeOf(config),policy,
    tenant:'synthetic-only',clientOrder:['ChatGPT','Claude'],minimumCell:5,approvedRelease:config.release,
    inputs:digest([config,attestation,policy]),versions,target,...change})
  const custody=receipt('custody',{...stamps,releaseDigest:digest(release.body),versions,
    bindings:digest([privateUrl,encryption,signing,authority,cookies,jwks]),environment,
    effectiveRole:target.runtime,crmAuthority:input.crmEvidence.role,crmDb:input.crmEvidence.dbPin,crmTarget:input.crmEvidence.target,
    crmBuild:createHash('sha256').update(readFileSync('serving/out/crm/index.mjs')).digest('hex'),
    crmInputs:input.crmEvidence.inputs,privateOnly:true,privilegedMaterial:false,sharedCredentials:false,
    controlPlaneOnly:true,noAdminRetrieval:true,personalAdmin:true,...override})
  delete input.crmEvidence
  input.proof={release,custody}
}
export async function verifyInstallation(boot,owner){
  await owner.$executeRawUnsafe("DO $$ BEGIN RAISE LOG 'PILOT_INSTALL_CHECK'; END $$")
  const {endpoint,tls,...clean}=boot
  async function check(expected,change={},override={},action='valid'){
    const input=structuredClone(clean)
    await provision(input,change,override)
    const result=spawnSync(process.execPath,['tests/managed/install.mjs',action],{env,input:JSON.stringify(input),timeout:12000})
    assert.equal(result.status,expected?0:2,action)
  }
  await check(true)
  for(const action of ['missing','tamper','foreign','role','injected','credentials','live','default','version','client','demo','strict'])await check(false,{},{},action)
  await check(false,{expires:1})
  await check(false,{build:'a'.repeat(64)})
  await check(false,{target:{...target,grantor:target.manager}})
  await check(false,{}, {privilegedMaterial:true})
  await check(false,{}, {crmTarget:"f".repeat(64)})
  await check(false,{}, {effectiveRole:target.manager})
  await check(false,{}, {noAdminRetrieval:false})
  for(const [bad,restore] of [
    ['ALTER ROLE fixture_publisher LOGIN','ALTER ROLE fixture_publisher NOLOGIN'],
    ['GRANT fixture_runtime TO extra_login','REVOKE fixture_runtime FROM extra_login'],
    ['GRANT fixture_runtime TO dedicated_controller WITH SET TRUE','GRANT fixture_runtime TO dedicated_controller WITH SET FALSE'],
    ['GRANT extra_login TO fixture_runtime','REVOKE extra_login FROM fixture_runtime']
  ]){
    await owner.$executeRawUnsafe(bad)
    await check(false)
    await owner.$executeRawUnsafe(restore)
  }
  await check(true)
  console.log('SIGNED_INSTALL_AND_DRIFT_PASS')
}

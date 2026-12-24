import assert from 'node:assert/strict'
import {generateKeyPairSync,sign,randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {PrismaClient} from '@prisma/client'
import {assertServingBackend,assertIsolatedReview} from '../../src/lib/mcp/hostedProfileAttestation.ts'
import {physicalTargetHash,hostedClusterHash} from '../../src/lib/mcp/hostedProfile.mjs'

const root=process.env.FIXTURE_ROOT
assert.match(root,/^\/tmp\/lh-[a-zA-Z0-9]{6}$/)
const owner=new PrismaClient({datasourceUrl:'postgresql://synthetic@localhost:25432/private_fixture?host='+root+'/ledger&connection_limit=1'})
const runtime=new PrismaClient({datasourceUrl:'postgresql://fixture_runtime:'+readFileSync(root+'/runtime','utf8').trim()+
  '@127.0.0.1:25432/private_fixture?sslmode=require&sslaccept=strict&sslcert='+resolve('tests/durable/public-ca.crt')+'&connection_limit=1'})
const sql=s=>owner.$executeRawUnsafe(s)
try{
  const [meta]=await owner.$queryRaw`SELECT system_identifier::text AS system,current_database() AS database,
    d.oid::text AS "databaseOid" FROM pg_control_system(),pg_database d WHERE d.datname=current_database()`
  const roles=await owner.$queryRaw`SELECT oid::text AS id,rolname::text AS name FROM pg_roles`
  const role=name=>roles.find(r=>r.name===name)
  const target={...meta,runtime:role('fixture_runtime'),publisher:role('fixture_publisher'),
    admin:role('dedicated_controller'),grantor:role('synthetic')}
  const config={privateRole:target.runtime.name,profile:{publisher:{role:target.publisher.name},
    private:{role:target.runtime.name,targetHash:physicalTargetHash(meta.database,meta.databaseOid,meta.system)},
    capacity:{privateRoleLimit:2,privateServerMaxConnections:60,privateReservedConnections:3,privateClusterHash:hostedClusterHash(meta.system)}}}
  const keys=generateKeyPairSync('ed25519')
  const anchor={key:keys.publicKey,target,challenge:randomBytes(32).toString('hex')}
  function issue(change={},key=keys.privateKey){
    const payload=JSON.stringify({scope:'isolated-private-review-v1',target,dedicated:true,sharedCrm:false,
      workloadAdminAccess:false,issued:Date.now(),expires:Date.now()+15000,challenge:anchor.challenge,...change})
    return {payload,signature:sign(null,Buffer.from(payload),key)}
  }
  const ordinary=()=>runtime.$transaction(tx=>assertServingBackend(tx,config))
  const review=proof=>runtime.$transaction(tx=>assertIsolatedReview(tx,config,anchor,proof))
  await ordinary()
  await sql('GRANT fixture_runtime, fixture_publisher TO dedicated_controller WITH ADMIN TRUE, INHERIT FALSE, SET FALSE')
  await assert.rejects(ordinary)
  await review(issue())
  await assert.rejects(review(null))
  await assert.rejects(review(issue({target:{...target,grantor:role('extra_login')}})))
  const forgedPin={...target,grantor:role('extra_login')}
  await assert.rejects(runtime.$transaction(tx=>assertIsolatedReview(tx,config,
    {...anchor,target:forgedPin},issue({target:forgedPin}))))
  await assert.rejects(review({...issue(),signature:Buffer.alloc(64)}))
  await assert.rejects(review(issue({},generateKeyPairSync('ed25519').privateKey)))
  for(const delta of [{sharedCrm:true},{dedicated:false},{workloadAdminAccess:true},{expires:0},{challenge:'a'.repeat(64)},
    {target:{...target,databaseOid:'1'}},{target:{...target,admin:role('extra_login')}}])await assert.rejects(review(issue(delta)))
  for(const [drift,restore] of [
    ['ALTER ROLE fixture_publisher LOGIN','ALTER ROLE fixture_publisher NOLOGIN'],
    ['GRANT fixture_runtime TO extra_login','REVOKE fixture_runtime FROM extra_login'],
    ['GRANT fixture_runtime TO dedicated_controller WITH SET TRUE','GRANT fixture_runtime TO dedicated_controller WITH SET FALSE'],
    ['GRANT fixture_publisher TO dedicated_controller WITH INHERIT TRUE','GRANT fixture_publisher TO dedicated_controller WITH INHERIT FALSE'],
    ['GRANT extra_login TO fixture_runtime','REVOKE extra_login FROM fixture_runtime'],
    ['GRANT dedicated_controller TO extra_login','REVOKE dedicated_controller FROM extra_login'],
    ['GRANT DELETE ON analytics_private."Release" TO fixture_runtime','REVOKE DELETE ON analytics_private."Release" FROM fixture_runtime']
  ]){
    await sql(drift)
    await assert.rejects(review(issue()))
    await sql(restore)
    await review(issue())
  }
  await assert.rejects(runtime.$executeRawUnsafe('SET ROLE dedicated_controller'))
  await assert.rejects(ordinary)
  console.log('CUSTODY_PASS strictDefault=denied controlledReview=accepted drift=denied')
}finally{await owner.$disconnect();await runtime.$disconnect()}

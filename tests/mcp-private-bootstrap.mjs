import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {PrismaClient} from '@prisma/client'
import {renderLockedPrivateBootstrap} from '../scripts/mcp-render-private-bootstrap.mjs'

const base=new URL(process.env.ANALYTICS_QA_URL||'about:blank')
assert.equal(base.hostname,'127.0.0.1');assert.ok(base.port&&base.port!=='5432');assert.equal(base.pathname,'/analytics_qa');assert.equal(base.search+base.hash,'')
const target=new URL(base);target.pathname='/postgres'
const db=new PrismaClient({datasourceUrl:target.href}),roles=['legalhub_mcp_runtime','legalhub_analytics_publisher']
const inherited=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|windir|temp|tmp|localappdata|userprofile|home)$/i.test(k)))
const env={...inherited,PGHOST:target.hostname,PGPORT:target.port,PGUSER:decodeURIComponent(target.username),PGPASSWORD:decodeURIComponent(target.password),PGDATABASE:'postgres'}
const invoke=identity=>spawnSync(process.platform==='win32'?'C:/Program Files/PostgreSQL/18/bin/psql.exe':'psql',['-X','-v','ON_ERROR_STOP=1','-v','expected_database_identity='+identity,'-f','scripts/security/mcp-private-bootstrap-locked.sql'],{env,encoding:'utf8',timeout:30000,windowsHide:true})
const rendered=identity=>spawnSync(process.platform==='win32'?'C:/Program Files/PostgreSQL/18/bin/psql.exe':'psql',['-X','-v','ON_ERROR_STOP=1'],{env,input:renderLockedPrivateBootstrap(identity),encoding:'utf8',timeout:30000,windowsHide:true})
let created=false
try{
  assert.equal((await db.$queryRaw`SELECT 1 FROM pg_namespace WHERE nspname IN ('analytics_private','mcp_private')`).length,0)
  assert.equal((await db.$queryRaw`SELECT 1 FROM pg_roles WHERE rolname IN ('legalhub_mcp_runtime','legalhub_analytics_publisher')`).length,0)
  const [identity]=await db.$queryRaw`SELECT encode(sha256(convert_to(s.system_identifier::text||':'||d.oid::text,'UTF8')),'hex') AS binding FROM pg_control_system() s CROSS JOIN pg_database d WHERE d.datname=current_database()`
  assert.equal(invoke('0'.repeat(64)).status,3,'Wrong target identity must roll back without provisioning')
  assert.equal((await db.$queryRaw`SELECT 1 FROM pg_roles WHERE rolname IN ('legalhub_mcp_runtime','legalhub_analytics_publisher')`).length,0)
  assert.throws(()=>renderLockedPrivateBootstrap('not-a-verified-identity'),/IDENTITY_REQUIRED/)
  const result=rendered(identity.binding)
  assert.equal(result.status,0,'Identity-bound locked bootstrap must succeed in disposable postgres')
  created=true
  const flags=await db.$queryRaw`SELECT rolname,rolcanlogin,rolsuper,rolinherit,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls FROM pg_roles WHERE rolname IN ('legalhub_mcp_runtime','legalhub_analytics_publisher') ORDER BY rolname`
  assert.equal(flags.length,2)
  for(const r of flags)for(const [k,v] of Object.entries(r))if(k!=='rolname')assert.equal(v,false,'Prepared identities must remain inert and unprivileged')
  assert.equal((await db.$queryRaw`SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname IN ('legalhub_mcp_runtime','legalhub_analytics_publisher')`).length,0)
  const tables=await db.$queryRaw`SELECT relname,relrowsecurity,relforcerowsecurity FROM pg_class WHERE relnamespace IN ('analytics_private'::regnamespace,'mcp_private'::regnamespace) AND relkind='r'`
  assert.equal(tables.length,8);assert.ok(tables.every(t=>t.relrowsecurity&&t.relforcerowsecurity))
  for(const role of roles){
    const [ddl]=await db.$queryRaw`SELECT has_database_privilege(${role},current_database(),'CREATE,TEMPORARY') AS db,has_schema_privilege(${role},'public','CREATE') AS public`
    assert.deepEqual(ddl,{db:false,public:false})
  }
  assert.equal((await db.$queryRaw`SELECT count(*)::int AS n FROM mcp_private."Organization"`)[0].n,0)
  assert.equal(rendered(identity.binding).status,3,'A second bootstrap must refuse instead of repairing/rotating an existing store')
  console.log('MCP_LOCKED_BOOTSTRAP_PASS correct identity/empty target; wrong identity and repeat refused; roles2 NOLOGIN/no membership/admin; tables8 RLS FORCE; no DB TEMP/CREATE; organizations0; synthetic only')
}finally{
  if(created){
    await db.$executeRawUnsafe('DROP SCHEMA analytics_private,mcp_private CASCADE')
    for(const role of roles){await db.$executeRawUnsafe('DROP OWNED BY "'+role+'"');await db.$executeRawUnsafe('DROP ROLE "'+role+'"')}
  }
  await db.$disconnect()
}

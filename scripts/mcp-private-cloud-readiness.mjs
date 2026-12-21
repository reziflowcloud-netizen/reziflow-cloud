import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash,randomUUID,X509Certificate} from 'node:crypto'
import {readFileSync,statSync} from 'node:fs'
import {resolve,dirname,join} from 'node:path'
import {PrismaClient} from '@prisma/client'

let stage='profile',owner,local,restored,created=false,dump
const createdRoles=[]
const inherited=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|windir|temp|tmp|localappdata|userprofile|home)$/i.test(k)))
const localDb='mcp_cloud_restore_qa',roles=['legalhub_mcp_runtime','legalhub_analytics_publisher']
const tool=name=>process.platform==='win32'?'C:/Program Files/PostgreSQL/18/bin/'+name+'.exe':name
const ca=resolve(import.meta.dirname,'../certs/supabase-prod-ca-2021.pem')
function pgEnv(url){return {...inherited,PGHOST:url.hostname,PGPORT:url.port||'5432',PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:url.pathname.slice(1),PGCONNECT_TIMEOUT:'3',...(url.hostname==='127.0.0.1'?{}:{PGSSLMODE:'verify-full',PGSSLROOTCERT:ca})}}
function invoke(name,url,args){const r=spawnSync(tool(name),args,{env:pgEnv(url),encoding:'utf8',timeout:60000,windowsHide:true});if(r.status!==0)throw Object.assign(Error('PRIVATE_NATIVE_TOOL_REFUSED'),{code:'NATIVE_'+name.toUpperCase()+'_REFUSED'})}
function fingerprint(rows){return createHash('sha256').update(JSON.stringify(rows)).digest('hex')}
async function schema(db){return db.$queryRaw`SELECT n.nspname AS schema,c.relname AS table,c.relrowsecurity AS rls,c.relforcerowsecurity AS force,
 (SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid)) ORDER BY a.attnum) FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped) AS columns,
 -- PG18 additionally catalogs NOT NULL as constraint type n; PG17 uses attnotnull.
 -- Compare nullability above on EVERY column, and all other constraints here.
 (SELECT jsonb_agg(jsonb_build_array(k.conname,k.contype,pg_get_constraintdef(k.oid)) ORDER BY k.conname) FROM pg_constraint k WHERE k.conrelid=c.oid AND k.contype<>'n') AS constraints,
 (SELECT jsonb_agg(jsonb_build_array(p.polname,p.polcmd,p.polpermissive,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid),(SELECT jsonb_agg(r.rolname ORDER BY r.rolname) FROM pg_roles r WHERE r.oid=ANY(p.polroles))) ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid=c.oid) AS policies
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('analytics_private','mcp_private') AND c.relkind='r' ORDER BY n.nspname,c.relname`}
async function counts(db){const out=[];for(const [s,t] of [['analytics_private','Release'],['analytics_private','Quota'],['mcp_private','Organization'],['mcp_private','Connection'],['mcp_private','Artifact'],['mcp_private','Quota'],['mcp_private','Journal'],['mcp_private','ControlAudit']])out.push((await db.$queryRawUnsafe('SELECT count(*)::int AS n FROM '+s+'."'+t+'"'))[0].n);return out}
async function run(){
  if(process.env.DEBUG||process.env.RUST_LOG||process.env.PRISMA_QUERY_ENGINE_LOG_LEVEL)throw Error('VERBOSE_LOGGING_REFUSED')
  const chunks=[];let size=0;for await(const chunk of process.stdin){size+=chunk.length;assert.ok(size<=16384);chunks.push(chunk)}
  const p=JSON.parse(Buffer.concat(chunks).toString('utf8'));chunks.length=0
  assert.equal(p.version,1);assert.equal(p.projectRef,'ubxqqhveaitnsdeicjva');assert.equal(p.database,'postgres');assert.equal(p.productionCrmAccess,false)
  assert.equal(p.binding,'6253674572a05ecdd395d63245656049521a09fbe8e4b29fbd1f064d76d7f0b1');assert.equal(p.poolerHost,'aws-1-eu-west-1.pooler.supabase.com');assert.equal(p.poolerUser,'postgres.ubxqqhveaitnsdeicjva');assert.ok(typeof p.password==='string'&&p.password.length>=12)
  const vault=resolve(p.vaultDirectory);assert.equal(vault,resolve(process.env.LOCALAPPDATA,'LegalHubMcp/release-20261221'))
  assert.equal(new X509Certificate(readFileSync(ca)).fingerprint256,'80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA')
  const base=new URL(process.env.PRIVATE_RESTORE_QA_URL||'about:blank');assert.equal(base.hostname,'127.0.0.1');assert.ok(base.port&&base.port!=='5432');assert.equal(base.pathname,'/analytics_qa');assert.equal(base.search+base.hash,'')
  local=new PrismaClient({datasourceUrl:base.href,log:[]});assert.equal((await local.$queryRaw`SELECT 1 FROM pg_database WHERE datname=${localDb}`).length,0)
  assert.equal((await local.$queryRaw`SELECT 1 FROM pg_roles WHERE rolname IN ('legalhub_mcp_runtime','legalhub_analytics_publisher')`).length,0)
  const evidence=[];let sessionUrl
  for(const [kind,port] of [['session','5432'],['transaction','6543']]){
    stage='strict-'+kind
    const url=new URL('postgresql://localhost/postgres');url.hostname=p.poolerHost;url.port=port;url.username=p.poolerUser;url.password=p.password
    for(const [k,v] of Object.entries({sslmode:'require',sslaccept:'strict',sslcert:ca,connect_timeout:'3',pool_timeout:'3',socket_timeout:'3',connection_limit:'1'}))url.searchParams.set(k,v)
    if(kind==='transaction')url.searchParams.set('pgbouncer','true')
    const client=new PrismaClient({datasourceUrl:url.href,log:[]})
    try{
      for(let i=0;i<2;i++){
        await client.$connect()
        const proof=await client.$transaction(async tx=>{await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3000ms'");return (await tx.$queryRaw`SELECT current_database() AS database,encode(sha256(convert_to(s.system_identifier::text||':'||d.oid::text,'UTF8')),'hex') AS binding,(SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS backend_tls FROM pg_control_system() s CROSS JOIN pg_database d WHERE d.datname=current_database()`)[0]},{timeout:5000,maxWait:1000})
        assert.equal(proof.database,'postgres');assert.equal(proof.binding,p.binding);assert.equal(proof.backend_tls,true)
        assert.equal((await client.$queryRaw`SELECT 42 AS n`)[0].n,42);await client.$disconnect()
      }
      evidence.push({kind,strictCa:true,backendTls:true,coldWarm:true,binding:p.binding})
    }finally{await client.$disconnect()}
    if(kind==='session')sessionUrl=url
  }
  p.password=undefined
  stage='private-empty-source'
  owner=new PrismaClient({datasourceUrl:sessionUrl.href,log:[]})
  const before=await schema(owner);assert.equal(before.length,8);assert.ok(before.every(t=>t.rls&&t.force));assert.ok((await counts(owner)).every(n=>n===0),'PRIVATE_TEST_REQUIRES_EMPTY_SOURCE')
  const flags=await owner.$queryRaw`SELECT rolcanlogin FROM pg_roles WHERE rolname IN ('legalhub_mcp_runtime','legalhub_analytics_publisher')`
  assert.equal(flags.length,2);assert.ok(flags.every(r=>!r.rolcanlogin),'PRIVATE_ROLES_MUST_STAY_NOLOGIN')
  stage='cloud-logical-backup';dump=join(vault,'private-cloud-'+randomUUID().replaceAll('-','')+'.dump')
  invoke('pg_dump',sessionUrl,['--format=custom','--no-owner','--no-acl','--schema=analytics_private','--schema=mcp_private','--file='+dump])
  assert.ok(statSync(dump).size>100&&statSync(dump).size<20*1024*1024)
  stage='isolated-restore-create'
  await local.$executeRawUnsafe('CREATE DATABASE '+localDb);created=true
  for(const role of roles){await local.$executeRawUnsafe('CREATE ROLE "'+role+'" NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS');createdRoles.push(role)}
  const target=new URL(base);target.pathname='/'+localDb
  stage='isolated-restore-schema'
  invoke('psql',target,['-X','-v','ON_ERROR_STOP=1','-v','runtime_role='+roles[0],'-v','publisher_role='+roles[1],'-f',resolve(import.meta.dirname,'security/mcp-private-store.sql')])
  stage='isolated-restore-data'
  invoke('pg_restore',target,['--dbname='+localDb,'--exit-on-error','--single-transaction','--data-only','--no-owner','--no-acl',dump])
  restored=new PrismaClient({datasourceUrl:target.href,log:[]});stage='isolated-restore-schema-compare'
  const after=await schema(restored)
  if(fingerprint(after)!==fingerprint(before))console.error(JSON.stringify({event:'PRIVATE_SCHEMA_DIFFERENCE',tables:before.map((t,i)=>({schema:t.schema,table:t.table,fields:Object.keys(t).filter(k=>JSON.stringify(t[k])!==JSON.stringify(after[i]?.[k])),sourceConstraintTypes:(t.constraints||[]).map(c=>c[1]),targetConstraintTypes:(after[i]?.constraints||[]).map(c=>c[1])})).filter(t=>t.fields.length)}))
  assert.equal(fingerprint(after),fingerprint(before));stage='isolated-restore-counts';assert.deepEqual(await counts(restored),await counts(owner))
  stage='proof'
  console.log(JSON.stringify({event:'PRIVATE_CLOUD_READINESS_PASS',projectRef:'ubxqqhveaitnsdeicjva',utc:new Date().toISOString(),evidence,cloudTables:8,allRows:0,rolesNoLogin:2,cloudBackupToLocalRestore:true,schemaSha256:fingerprint(before),backupFile:dump,integrationEnabled:false,crmRowsRead:0,cloudWrites:0,scope:'actual strict Prisma/session+transaction backend TLS; empty cloud private logical backup->fresh local exact schema; not nonempty provider recovery proof'}))
}
try{await run()}catch(error){console.error(JSON.stringify({event:'PRIVATE_CLOUD_READINESS_REFUSED',stage,code:String(error.code||error.errorCode||'CHECK_FAILED'),...(typeof error.meta?.code==='string'&&/^[A-Z0-9]{5}$/.test(error.meta.code)?{sqlState:error.meta.code}:{})}));process.exitCode=1}
finally{
  await owner?.$disconnect();await restored?.$disconnect()
  if(local){try{if(created)await local.$executeRawUnsafe('DROP DATABASE '+localDb);for(const role of createdRoles)await local.$executeRawUnsafe('DROP ROLE "'+role+'"')}catch{console.error('PRIVATE_LOCAL_FIXTURE_CLEANUP_REQUIRED');process.exitCode=1}await local.$disconnect()}
  // The protected owner wrapper seals and verifies any native dump, even on failure.
}

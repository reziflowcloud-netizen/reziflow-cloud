import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {mkdirSync,readFileSync,rmSync} from 'node:fs'
import {resolve} from 'node:path'
import {PrismaClient} from '@prisma/client'
import {assertHostingRole} from '../src/lib/mcp/hostingRoles.ts'
import {releaseDigest} from '../src/lib/analytics/releaseIdentity.ts'

// Dedicated disposable fixtures only. Never accept a cloud host or default port.
const base=new URL(process.env.ANALYTICS_QA_URL||'about:blank')
assert.equal(base.hostname,'127.0.0.1');assert.ok(base.port&&base.port!=='5432')
assert.equal(base.pathname,'/analytics_qa');assert.equal(base.search+base.hash,'')
const names=['mcp_backup_source_qa','mcp_backup_restore_qa'],roles=[],clients=[],created=[]
const admin=new PrismaClient({datasourceUrl:base.href})
const suffix=randomUUID().replaceAll('-',''),dump=resolve('.qa','mcp-private-'+suffix+'.dump')
const inherited=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|windir|temp|tmp|localappdata|userprofile|home)$/i.test(k)))
const tool=name=>process.platform==='win32'?'C:/Program Files/PostgreSQL/18/bin/'+name+'.exe':name
function invoke(name,url,args){
  const env={...inherited,PGHOST:url.hostname,PGPORT:url.port,PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:url.pathname.slice(1),PGCONNECT_TIMEOUT:'3'}
  const p=spawnSync(tool(name),args,{env,encoding:'utf8',timeout:30000,windowsHide:true})
  assert.equal(p.status,0,'Synthetic '+name+' must succeed; no connection details or tool output logged')
}
let source,target,restricted
try{
  for(const name of names){
    assert.equal((await admin.$queryRaw`SELECT 1 FROM pg_database WHERE datname=${name}`).length,0,'Fresh disposable restore databases required')
    await admin.$executeRawUnsafe('CREATE DATABASE "'+name+'"')
    created.push(name)
    const url=new URL(base);url.pathname='/'+name
    const runtime='lh_backup_runtime_'+suffix,publisher='lh_backup_publisher_'+suffix
    if(!roles.length){
      roles.push(runtime,publisher)
      for(const role of roles)await admin.$executeRawUnsafe('CREATE ROLE "'+role+'" LOGIN PASSWORD \'synthetic-only\' NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS')
    }
    invoke('psql',url,['-X','-v','ON_ERROR_STOP=1','-v','runtime_role='+runtime,'-v','publisher_role='+publisher,'-f','scripts/security/mcp-private-store.sql'])
    const db=new PrismaClient({datasourceUrl:url.href});clients.push(db)
    if(name===names[0])source={url,db};else target={url,db}
  }
  const pins=new Map()
  for(const [organization,leads] of [['synthetic-backup-A',10],['synthetic-backup-B',5]]){
    const payload={synthetic:true,organization,leads,asOf:'2026-12-01T00:00:00.000Z'}
    pins.set(organization,releaseDigest(organization,'2026-11',payload))
    await source.db.$executeRaw`INSERT INTO analytics_private."Release" (organization,month,payload) VALUES (${organization},'2026-11',${JSON.stringify(payload)}::jsonb)`
    await source.db.$executeRaw`INSERT INTO mcp_private."Organization" (organization,enabled,consent_actor,consent_version,consent_reference,consent_at) VALUES (${organization},true,1,'synthetic-only','backup-fixture',now())`
    await source.db.$executeRaw`INSERT INTO mcp_private."Connection" (id,organization,actor,session,client) VALUES (${organization},${organization},1,1,'synthetic-backup-client')`
  }
  await source.db.$executeRaw`INSERT INTO mcp_private."Artifact" (model,key,value,expires) VALUES ('Session','synthetic-key','synthetic-no-secret',now()+interval '1 hour')`
  await source.db.$executeRaw`INSERT INTO mcp_private."Journal" (connection,tool,outcome) VALUES ('synthetic-backup-A','analytics_summary','allowed')`
  mkdirSync(resolve('.qa'),{recursive:true})
  invoke('pg_dump',source.url,['--format=custom','--data-only','--no-owner','--no-acl','--schema=analytics_private','--schema=mcp_private','--file='+dump])
  assert.ok(readFileSync(dump).length>100,'Actual synthetic logical backup must exist')
  // Fresh reviewed schema/roles are recreated first; passwords are never a dump.
  invoke('pg_restore',target.url,['--dbname='+target.url.pathname.slice(1),'--exit-on-error','--single-transaction','--data-only','--no-owner','--no-acl',dump])
  // Global hosting remains OFF throughout. Containment precedes any runtime use.
  await target.db.$transaction(async tx=>{
    await tx.$executeRaw`UPDATE mcp_private."Organization" SET enabled=false`
    await tx.$executeRaw`UPDATE mcp_private."Connection" SET revoked=true`
    await tx.$executeRaw`DELETE FROM mcp_private."Artifact"`
  })
  const rows=await target.db.$queryRaw`SELECT organization,payload FROM analytics_private."Release" ORDER BY organization`
  assert.equal(rows.length,2)
  // Use the actual serving/recovery canonical digest, including identity/month.
  for(const row of rows){
    assert.equal(releaseDigest(row.organization,'2026-11',row.payload),pins.get(row.organization))
    assert.notEqual(releaseDigest('foreign-organization','2026-11',row.payload),pins.get(row.organization))
    assert.notEqual(releaseDigest(row.organization,'2026-11',{...row.payload,leads:1}),pins.get(row.organization))
  }
  const [state]=await target.db.$queryRaw`SELECT (SELECT count(*)::int FROM mcp_private."Organization" WHERE enabled) AS enabled,(SELECT count(*)::int FROM mcp_private."Connection" WHERE NOT revoked) AS live,(SELECT count(*)::int FROM mcp_private."Artifact") AS artifacts,(SELECT count(*)::int FROM mcp_private."Journal") AS audit`
  assert.deepEqual(state,{enabled:0,live:0,artifacts:0,audit:1})
  const runtimeUrl=new URL(target.url);runtimeUrl.username=roles[0];runtimeUrl.password='synthetic-only'
  restricted=new PrismaClient({datasourceUrl:runtimeUrl.href})
  await assertHostingRole(restricted,roles[0],'private')
  await assert.rejects(restricted.$executeRaw`CREATE TEMP TABLE forbidden_temp (id int)`,e=>e.meta?.code==='42501')
  for(const [grant,revoke] of [
    ['GRANT TEMPORARY ON DATABASE mcp_backup_restore_qa TO ','REVOKE TEMPORARY ON DATABASE mcp_backup_restore_qa FROM '],
    ['GRANT CREATE ON SCHEMA public TO ','REVOKE CREATE ON SCHEMA public FROM ']
  ]){
    await target.db.$executeRawUnsafe(grant+'"'+roles[0]+'"')
    try{await assert.rejects(assertHostingRole(restricted,roles[0],'private'),/MCP_PRIVATE_ROLE_REFUSED/)}
    finally{await target.db.$executeRawUnsafe(revoke+'"'+roles[0]+'"')}
  }
  await assertHostingRole(restricted,roles[0],'private')
  assert.equal((await restricted.$queryRaw`SELECT * FROM analytics_private."Release"`).length,2)
  await assert.rejects(restricted.$executeRaw`UPDATE analytics_private."Release" SET payload='{}'::jsonb`,e=>e.meta?.code==='42501')
  assert.equal(await restricted.$executeRaw`UPDATE mcp_private."Connection" SET revoked=false`,0,'Restored revoked grants cannot be resurrected by runtime')
  assert.equal((await target.db.$queryRaw`SELECT relname FROM pg_class WHERE relnamespace IN ('analytics_private'::regnamespace,'mcp_private'::regnamespace) AND relkind='r' AND (NOT relrowsecurity OR NOT relforcerowsecurity)`).length,0)
  console.log('MCP_PRIVATE_RESTORE_PASS actual pg_dump/data-only restore; fresh reviewed schema/roles; pins2 preserved; OFF/revoke-all/purge-artifacts before runtime; immutable releases; audit retained; RLS FORCE; synthetic only. Provider physical restore and off-machine key recovery remain separate gates.')
}finally{
  await restricted?.$disconnect()
  for(const db of clients)await db.$disconnect()
  for(const name of created)await admin.$executeRawUnsafe('DROP DATABASE "'+name+'"')
  for(const role of roles)await admin.$executeRawUnsafe('DROP ROLE "'+role+'"')
  await admin.$disconnect();rmSync(dump,{force:true})
}

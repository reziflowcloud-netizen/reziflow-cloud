import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {PrismaClient} from '@prisma/client'
const target=new URL(process.env.DELETION_QA_URL||'about:blank')
assert.equal(target.hostname,'127.0.0.1');assert.ok(target.port&&target.port!=='5432');assert.equal(target.pathname,'/deletion_qa');assert.equal(target.search+target.hash,'')
const db=new PrismaClient({datasourceUrl:target.href})
try{
  assert.equal((await db.$queryRaw`SELECT count(*)::int AS n FROM pg_tables WHERE schemaname='public'`)[0].n,0,'fresh disposable database only')
  for(const name of ['anon','authenticated','service_role']){
    const [existing]=await db.$queryRaw`SELECT rolcanlogin FROM pg_roles WHERE rolname=${name}`
    if(existing)assert.equal(existing.rolcanlogin,false,'Synthetic managed-role fixture must never be a login')
    else await db.$executeRawUnsafe('CREATE ROLE "'+name+'" NOLOGIN')
    await db.$executeRawUnsafe('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO "'+name+'"')
  }
}finally{await db.$disconnect()}
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(path|systemroot|windir|tmp|temp|home|userprofile|localappdata)$/i.test(key)))
env.DATABASE_URL=target.href
const r=spawnSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{env,stdio:'inherit'})
if(r.status!==0)process.exit(r.status||1)

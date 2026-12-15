import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { PrismaClient } from '@prisma/client'
const url=new URL(process.env.ANALYTICS_QA_URL||'about:blank'),other=new URL(process.env.ANALYTICS_LEDGER_QA_URL||'about:blank')
assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port&&url.port!=='5432');assert.equal(url.pathname,'/analytics_qa')
assert.equal(other.hostname,url.hostname);assert.equal(other.port,url.port);assert.equal(other.username,url.username);assert.equal(other.pathname,'/analytics_release_qa');assert.equal(url.search+other.search+url.hash+other.hash,'')
const db=new PrismaClient({datasourceUrl:url.href})
try{
  const [row]=await db.$queryRaw`SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r'`
  assert.equal(row.n,0,'Requires a fresh disposable CRM database')
  const existing=await db.$queryRaw`SELECT 1 FROM pg_database WHERE datname='analytics_release_qa'`
  assert.equal(existing.length,0,'Requires a fresh disposable ledger database')
  await db.$executeRawUnsafe('CREATE DATABASE analytics_release_qa')
}finally{await db.$disconnect()}
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(path|systemroot|windir|tmp|temp|home|userprofile|localappdata)$/i.test(key)))
env.DATABASE_URL=url.href
const result=spawnSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{env,stdio:'inherit'})
if(result.status!==0)process.exit(result.status??1)
const ledger=new PrismaClient({datasourceUrl:other.href})
try{
  for(const sql of [
    'CREATE SCHEMA analytics_private',
    'CREATE TABLE analytics_private."Release" (organization text NOT NULL,month text NOT NULL,payload jsonb NOT NULL,PRIMARY KEY(organization,month))',
    'CREATE TABLE analytics_private."Quota" (scope text NOT NULL,minute timestamptz NOT NULL,count int NOT NULL,PRIMARY KEY(scope,minute))',
  ])await ledger.$executeRawUnsafe(sql)
}finally{await ledger.$disconnect()}

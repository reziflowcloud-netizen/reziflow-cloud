import assert from 'node:assert/strict'
import { PrismaClient } from '@prisma/client'

const target=new URL(process.env.ANALYTICS_LEDGER_QA_URL||'about:blank')
assert.equal(target.hostname,'127.0.0.1');assert.ok(target.port&&target.port!=='5432');assert.equal(target.pathname,'/analytics_release_qa');assert.equal(target.search+target.hash,'')
const db=new PrismaClient({datasourceUrl:target.href})
try{
  // Test-only DDL. Product code has no provisioning path.
  for(const sql of [
    'CREATE SCHEMA IF NOT EXISTS analytics_private',
    'CREATE TABLE IF NOT EXISTS analytics_private."Release" (organization text NOT NULL,month text NOT NULL,payload jsonb NOT NULL,PRIMARY KEY(organization,month))',
    'CREATE TABLE IF NOT EXISTS analytics_private."Quota" (scope text NOT NULL,minute timestamptz NOT NULL,count int NOT NULL,PRIMARY KEY(scope,minute))',
    'CREATE SCHEMA IF NOT EXISTS mcp_private',
    'CREATE TABLE IF NOT EXISTS mcp_private."Artifact" (model text NOT NULL,key text NOT NULL,value text NOT NULL,expires timestamptz NOT NULL,consumed bigint,grant_key text,uid text,user_code text,PRIMARY KEY(model,key))',
    'CREATE INDEX IF NOT EXISTS artifact_grant ON mcp_private."Artifact" (grant_key)',
    'CREATE INDEX IF NOT EXISTS artifact_uid ON mcp_private."Artifact" (model,uid)',
    'CREATE TABLE IF NOT EXISTS mcp_private."Organization" (organization text PRIMARY KEY,enabled boolean NOT NULL DEFAULT false,consent_actor int,consent_version text,consent_reference text,consent_at timestamptz)',
    'CREATE TABLE IF NOT EXISTS mcp_private."Connection" (id text PRIMARY KEY,organization text NOT NULL,actor int NOT NULL,session int NOT NULL,client text NOT NULL,revoked boolean NOT NULL DEFAULT false,created timestamptz NOT NULL DEFAULT now(),expires timestamptz NOT NULL DEFAULT (now()+interval \'1 hour\'))',
    'CREATE INDEX IF NOT EXISTS connection_owner ON mcp_private."Connection" (organization,actor,created)',
    'CREATE TABLE IF NOT EXISTS mcp_private."ControlAudit" (id bigserial PRIMARY KEY,organization text NOT NULL,actor int NOT NULL,kind text NOT NULL CHECK(kind IN (\'org_enabled\',\'org_disabled\',\'connection_revoked\')),connection text,policy_version text,reference text,created timestamptz NOT NULL DEFAULT now())',
    'CREATE TABLE IF NOT EXISTS mcp_private."Quota" (scope text NOT NULL,minute timestamptz NOT NULL,count int NOT NULL,PRIMARY KEY(scope,minute))',
    'CREATE TABLE IF NOT EXISTS mcp_private."Journal" (id bigserial PRIMARY KEY,connection text NOT NULL,tool text NOT NULL CHECK(tool IN (\'analytics_catalog\',\'analytics_summary\',\'transport\')),outcome text NOT NULL CHECK(outcome IN (\'allowed\',\'denied\')),created timestamptz NOT NULL DEFAULT now())',
  ])await db.$executeRawUnsafe(sql)
  console.log('SYNTHETIC_MCP_PRIVATE_SCHEMA_READY')
}finally{await db.$disconnect()}

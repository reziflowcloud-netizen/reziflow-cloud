import {readFileSync,realpathSync} from 'node:fs'
import {createHash} from 'node:crypto'
import type {PrismaClient,Prisma} from '@prisma/client'
import {ISOLATED_PILOT_MODE} from './isolatedPilotPolicy.ts'

export function isolatedPilotAuthConfig(env:NodeJS.ProcessEnv=process.env){
  if(!env.MCP_ISOLATED_PILOT_MODE)return null
  try{
    if(env.MCP_ISOLATED_PILOT_MODE!==ISOLATED_PILOT_MODE||env.VERCEL||env.MCP_DATA_MODE!=='synthetic'||env.DATABASE_URL!=='postgresql://synthetic@127.0.0.1:1/never_connect'||env.DEBUG||env.RUST_LOG||env.PRISMA_QUERY_ENGINE_LOG_LEVEL)throw Error()
    const url=new URL(env.MCP_AUTH_DATABASE_URL||''),role=env.MCP_AUTH_ROLE||''
    if(new Set(url.searchParams.keys()).size!==[...url.searchParams.keys()].length)throw Error()
    if(url.protocol!=='postgresql:'||url.hostname!=='127.0.0.1'||Number(url.port)<=1024||url.port==='5432'||url.pathname!=='/analytics_qa'||url.hash||!/^lh_web_auth_qa_[a-f0-9]{32}$/.test(role)||decodeURIComponent(url.username)!==role||!url.password)throw Error()
    if(url.searchParams.get('sslmode')!=='require'||url.searchParams.get('sslaccept')!=='strict'||!url.searchParams.get('sslcert')||[...url.searchParams.keys()].some(k=>!['sslmode','sslaccept','sslcert','connection_limit','connect_timeout','pool_timeout','socket_timeout'].includes(k)))throw Error()
    const certificate=readFileSync(realpathSync(url.searchParams.get('sslcert')!))
    if(createHash('sha256').update(certificate).digest('hex')!==env.MCP_AUTH_CA_SHA256)throw Error()
    for(const [key,value] of Object.entries({connection_limit:'2',connect_timeout:'5',pool_timeout:'5',socket_timeout:'5'}))url.searchParams.set(key,value)
    return {url:url.href,role}
  }catch{throw Error('MCP_ISOLATED_AUTH_CONFIGURATION_REFUSED')}
}

export async function assertIsolatedPilotAuth(db:Pick<PrismaClient,'$queryRaw'>){
  const config=isolatedPilotAuthConfig()
  if(!config)return
  const [role]=await db.$queryRaw<{name:string;session:string;privileged:boolean;memberships:number;ssl:boolean;inherit:boolean;login:boolean;readOnly:string}[]>`
    SELECT current_user AS name,session_user AS session,(rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) AS privileged,
      (SELECT count(*)::int FROM pg_auth_members WHERE member=r.oid) AS memberships,
      (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS ssl,rolinherit AS inherit,rolcanlogin AS login,
      current_setting('transaction_read_only') AS "readOnly" FROM pg_roles r WHERE rolname=current_user`
  if(!role||role.name!==config.role||role.session!==config.role||role.privileged||role.memberships||role.ssl!==true||role.inherit||!role.login||role.readOnly!=='on')throw Error('MCP_ISOLATED_AUTH_ROLE_REFUSED')
  const [extra]=await db.$queryRaw<{present:boolean}[]>`
    SELECT has_database_privilege(current_user,current_database(),'CREATE')
      OR EXISTS(SELECT 1 FROM pg_namespace WHERE has_schema_privilege(current_user,oid,'CREATE'))
      OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%'
        AND ((c.relkind IN('r','p','v','m','f') AND (has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE')
          OR has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE') OR ((n.nspname,c.relname) NOT IN (('public','User'),('public','Organization')) AND has_any_column_privilege(current_user,c.oid,'SELECT'))))
          OR CASE WHEN c.relkind='S' THEN has_sequence_privilege(current_user,c.oid,'USAGE,SELECT,UPDATE') ELSE false END)) AS present`
  if(extra.present)throw Error('MCP_ISOLATED_AUTH_ROLE_REFUSED')
  const allowed:Record<string,string[]>={User:['id','password','email','name','role','restrictedAccess','avatarUrl','organizationId','sessionVersion'],Organization:['id','name','status','plan','billingStatus','trialEndsAt','currentPeriodEndsAt']}
  const columns=await db.$queryRaw<{table:string;column:string}[]>`
    SELECT c.relname AS table,a.attname AS column FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
    WHERE c.relnamespace='public'::regnamespace AND c.relkind IN('r','p','v','m','f') AND a.attnum>0 AND NOT a.attisdropped
      AND has_column_privilege(current_user,c.oid,a.attnum,'SELECT') LIMIT 5001`
  if(columns.length>5000||columns.some(c=>!allowed[c.table]?.includes(c.column)))throw Error('MCP_ISOLATED_AUTH_ROLE_REFUSED')
}

export async function isolatedPilotAuthRead<T>(db:PrismaClient,read:(client:Prisma.TransactionClient)=>Promise<T>):Promise<T>{
  if(!isolatedPilotAuthConfig())return read(db)
  return db.$transaction(async tx=>{
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3000ms'")
    await assertIsolatedPilotAuth(tx)
    return read(tx)
  },{timeout:4000,maxWait:1000})
}

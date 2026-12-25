import type {PrismaClient,Prisma} from '@prisma/client'
import {assertCrmPilotDbScope} from './crmPilotProfiles.ts'
import {hostedProfileConfig,hostedCapacityBudget,physicalTargetHash,hostedClusterHash} from './hostedProfile.mjs'
export type HostedConfig=NonNullable<ReturnType<typeof hostedProfileConfig>>
export type HostedRoleKind='auth'|'reader'|'private'
type Db=Pick<Prisma.TransactionClient,'$queryRaw'|'$executeRawUnsafe'>
const authColumns={User:['id','password','email','name','role','restrictedAccess','avatarUrl','organizationId','sessionVersion'],Organization:['id','name','status','plan','billingStatus','trialEndsAt','currentPeriodEndsAt']}
const readerColumns={Organization:['id','status'],User:['id','organizationId','role','restrictedAccess','sessionVersion'],Lead:['id','organizationId','createdAt','source','status','convertedClientId','convertedAt'],Client:['id','organizationId','createdAt'],Case:['id','organizationId','createdAt','status','documentsReady','clientId','serviceId'],Service:['id','organizationId'],Task:['id','organizationId','createdAt','status','dueDate']}
const privateRights:Record<string,{select?:true;insert?:true|string[];update?:true|string[];delete?:true}>={
  'analytics_private.Release':{select:true},'analytics_private.Quota':{select:true,insert:true,update:true},
  'mcp_private.Organization':{select:true,insert:true,update:['enabled','consent_actor','consent_version','consent_reference','consent_at']},
  'mcp_private.Connection':{select:true,insert:['id','organization','actor','session','client','revoked'],update:['revoked']},
  'mcp_private.Artifact':{select:true,insert:true,delete:true,update:['value','expires','consumed','grant_key','uid','user_code']},
  'mcp_private.Quota':{select:true,insert:true,update:true},'mcp_private.Journal':{insert:true},'mcp_private.ControlAudit':{insert:true},
}
function refused():never{throw Error('MCP_HOSTED_SESSION_ATTESTATION_REFUSED')}
export function hostedPilotActor(config:HostedConfig,actor:unknown,organization:unknown){
  return Number.isInteger(actor)&&config.profile.pilots.some(p=>p.consentActorId===actor&&p.organization===organization)
}
export async function assertHostedProfileSession(db:Db,kind:HostedRoleKind,config:HostedConfig){
  try{
    const current=hostedProfileConfig()
    if(!current||current.profileDigest!==config.profileDigest)refused()
    hostedCapacityBudget(config.profile)
    await checkSession(db,kind,config)
  }catch{refused()}
}

// No production profile is accepted through this fixture entry point.
// Reuse the complete backend/ACL checks without synthesizing CRM credentials.
export async function assertSplitFixtureSession(db:Db,config:HostedConfig){
  if(process.env.VERCEL||process.env.DATABASE_URL||process.env.MCP_SPLIT_FIXTURE!=='8041852969'||
    config.privateRole!=='fixture_runtime'||config.profile.publisher.role!=='fixture_publisher'||
    config.profile.capacity.privateRoleLimit!==2)refused()
  await checkSession(db,'private',config)
}
export async function assertServingBackend(db:Db,config:HostedConfig){
  if(config.profile.capacity.privateRoleLimit!==2||config.privateRole!==config.profile.private.role||
     config.privateRole===config.profile.publisher.role)refused()
  await checkSession(db,'private',config)
}
// A verified in-memory ticket is minted only by the independent pilot verifier.
export async function assertTestRezidentsBackend(db:Db,config:HostedConfig,ticket:unknown){
  const {assertPilotGraph}=await import('../../../serving/pilot.mjs')
  await db.$executeRawUnsafe('SET LOCAL search_path=pg_catalog,pg_temp')
  await assertPilotGraph(db,ticket,config)
  await checkSession(db,'private',config,1)
  await assertPilotGraph(db,ticket,config)
}
// Not selected by configuration or by either serving handler. Review harness only.
export async function assertIsolatedReview(db:Db,config:HostedConfig,anchor:unknown,attestation:unknown){
  if(process.env.VERCEL||process.env.GITHUB_ACTIONS!=='true'||config.profile.capacity.privateRoleLimit!==2)refused()
  const {reviewCustody}=await import('../../../serving/review/custody.mjs')
  await db.$executeRawUnsafe('SET LOCAL search_path=pg_catalog,pg_temp')
  const pin=await reviewCustody(db,anchor,attestation)
  if(pin.runtime.name!==config.privateRole||pin.runtime.name!==config.profile.private.role||
    pin.publisher.name!==config.profile.publisher.role)refused()
  await checkSession(db,'private',config,1)
  await reviewCustody(db,anchor,attestation)
}
async function checkSession(db:Db,kind:HostedRoleKind,config:HostedConfig,expectedEdges:0|1=0){
  try{
    await db.$executeRawUnsafe('SET LOCAL search_path=pg_catalog,pg_temp')
    const expected=kind==='auth'?config.profile.crm.authRole:kind==='reader'?config.profile.crm.readerRole:config.profile.private.role
    const roleLimit=kind==='auth'?config.profile.capacity.authRoleLimit:kind==='reader'?config.profile.capacity.readerRoleLimit:config.profile.capacity.privateRoleLimit
    const [session]=await db.$queryRaw<{name:string;session:string;database:string;oid:string;cluster:string;privileged:boolean;inherit:boolean;login:boolean;memberships:number;connections:number;limit:number;ssl:boolean;tls:string;readOnly:string;maxConnections:number;reserved:number}[]>`
      SELECT current_user AS name,session_user AS session,current_database() AS database,(SELECT oid::text FROM pg_database WHERE datname=current_database()) AS oid,
        (SELECT system_identifier::text FROM pg_control_system()) AS cluster,(rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) AS privileged,
        rolinherit AS inherit,rolcanlogin AS login,rolconnlimit AS "limit",(SELECT count(*)::int FROM pg_auth_members WHERE member=r.oid OR roleid=r.oid) AS memberships,
        (SELECT count(*)::int FROM pg_stat_activity WHERE usename=current_user) AS connections,
        (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS ssl,(SELECT version FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls,
        current_setting('transaction_read_only') AS "readOnly",current_setting('max_connections')::int AS "maxConnections",current_setting('superuser_reserved_connections')::int+COALESCE(current_setting('reserved_connections',true),'0')::int AS reserved
      FROM pg_roles r WHERE rolname=current_user`
    if(!session||session.name!==expected||session.session!==expected||session.privileged||session.inherit||!session.login||session.memberships!==expectedEdges||session.limit!==roleLimit||session.connections>roleLimit||session.ssl!==true||!/^TLSv1\.[23]$/.test(session.tls)||kind!=='private'&&session.readOnly!=='on')refused()
    const target=kind==='private'?config.profile.private.targetHash:config.profile.crm.targetHash
    const server=kind==='private'?config.profile.capacity.privateServerMaxConnections:config.profile.capacity.crmServerMaxConnections
    if(physicalTargetHash(session.database,session.oid,session.cluster)!==target||session.maxConnections!==server||hostedClusterHash(session.cluster)!==(kind==='private'?config.profile.capacity.privateClusterHash:config.profile.capacity.crmClusterHash)||session.reserved!==(kind==='private'?config.profile.capacity.privateReservedConnections:config.profile.capacity.crmReservedConnections))refused()
    const [ddl]=await db.$queryRaw<{create:boolean;temp:boolean}[]>`
      SELECT has_database_privilege(current_user,current_database(),'CREATE') OR EXISTS(SELECT 1 FROM pg_namespace WHERE nspname NOT LIKE 'pg_temp_%' AND has_schema_privilege(current_user,oid,'CREATE')) AS "create",
      has_database_privilege(current_user,current_database(),'TEMPORARY') AS temp`
    if(ddl.create||kind==='private'&&ddl.temp)refused()
    const columns=await db.$queryRaw<{schema:string;table:string;column:string;select:boolean;insert:boolean;update:boolean}[]>`
      SELECT n.nspname AS schema,c.relname AS table,a.attname AS column,
        has_column_privilege(current_user,c.oid,a.attnum,'SELECT') AS "select",has_column_privilege(current_user,c.oid,a.attnum,'INSERT') AS "insert",has_column_privilege(current_user,c.oid,a.attnum,'UPDATE') AS "update"
      FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%'
      AND c.relkind IN('r','p','v','m','f') AND a.attnum>0 AND NOT a.attisdropped
      AND NOT (n.nspname='extensions' AND c.relkind='v' AND c.relname IN ('pg_stat_statements','pg_stat_statements_info') AND NOT has_schema_privilege(current_user,n.oid,'USAGE'))
      AND (has_column_privilege(current_user,c.oid,a.attnum,'SELECT') OR has_column_privilege(current_user,c.oid,a.attnum,'INSERT') OR has_column_privilege(current_user,c.oid,a.attnum,'UPDATE')) LIMIT 5001`
    if(columns.length>5000)refused()
    for(const c of columns){
      if(kind!=='private'){
        const allowed=kind==='auth'?authColumns:readerColumns
        if(c.schema!=='public'||!allowed[c.table as keyof typeof allowed]?.includes(c.column as never)||c.insert||c.update||!c.select)refused()
      }else{
        if(expectedEdges===1&&c.schema==='pilot_control'&&c.table==='receipt'&&
             ['project','deployment','packet'].includes(c.column)&&c.select&&!c.insert&&!c.update)continue
          const allowed=privateRights[c.schema+'.'+c.table]
        if(!allowed||c.select&&!allowed.select)refused()
        for(const permission of ['insert','update'] as const){const permitted=allowed[permission];if(c[permission]&&!(permitted===true||Array.isArray(permitted)&&permitted.includes(c.column)))refused()}
      }
    }
    if(kind!=='private'&&columns.length!==(kind==='auth'?16:31))refused()
    if(kind!=='private')await assertCrmPilotDbScope(db,kind,config)
    const destructive=await db.$queryRaw<{schema:string;table:string;delete:boolean;truncate:boolean}[]>`
      SELECT n.nspname AS schema,c.relname AS table,has_table_privilege(current_user,c.oid,'DELETE') AS "delete",has_table_privilege(current_user,c.oid,'TRUNCATE') AS "truncate"
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%'
        AND c.relkind IN('r','p','v','m','f') AND (has_table_privilege(current_user,c.oid,'DELETE') OR has_table_privilege(current_user,c.oid,'TRUNCATE')) LIMIT 5001`
    if(destructive.length>5000||destructive.some(t=>t.truncate||kind!=='private'||!privateRights[t.schema+'.'+t.table]?.delete))refused()
    const sequences=await db.$queryRaw<{schema:string;name:string;usage:boolean;select:boolean;update:boolean}[]>`
      SELECT n.nspname AS schema,c.relname AS name,has_sequence_privilege(current_user,c.oid,'USAGE') AS "usage",has_sequence_privilege(current_user,c.oid,'SELECT') AS "select",has_sequence_privilege(current_user,c.oid,'UPDATE') AS "update"
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%' AND c.relkind='S'
      AND CASE WHEN c.relkind='S' THEN has_sequence_privilege(current_user,c.oid,'USAGE,SELECT,UPDATE') ELSE false END LIMIT 5001`
    if(sequences.length>5000||sequences.some(s=>kind!=='private'||s.schema!=='mcp_private'||!['Journal_id_seq','ControlAudit_id_seq'].includes(s.name)||s.select||s.update||!s.usage))refused()
    if(kind==='private'){
      const tables=await db.$queryRaw<{schema:string;name:string;rls:boolean;force:boolean;owner:boolean}[]>`SELECT n.nspname AS schema,c.relname AS name,c.relrowsecurity AS rls,c.relforcerowsecurity AS force,pg_get_userbyid(c.relowner)=current_user AS owner FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN('analytics_private','mcp_private') AND c.relkind IN('r','p')`
      if(tables.length!==8||tables.some(t=>!privateRights[t.schema+'.'+t.name]||!t.rls||!t.force||t.owner))refused()
      const [publisher]=await db.$queryRaw<{login:boolean;inherit:boolean;privileged:boolean;limit:number;memberships:number;sessions:number}[]>`
        SELECT rolcanlogin AS login,rolinherit AS inherit,(rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) AS privileged,rolconnlimit AS "limit",
          (SELECT count(*)::int FROM pg_auth_members WHERE member=r.oid OR roleid=r.oid) AS memberships,(SELECT count(*)::int FROM pg_stat_activity WHERE usename=r.rolname) AS sessions
        FROM pg_roles r WHERE rolname=${config.profile.publisher.role}`
      if(!publisher||publisher.login||publisher.inherit||publisher.privileged||publisher.limit!==1||publisher.memberships!==expectedEdges||publisher.sessions)refused()
    }
  }catch{refused()}
}

// Only this mode receives the facade. Legacy77 and ordinary clients are not
// wrapped. Every actual data operation is on the same attested backend/tx.
export function guardedHostedClient(raw:PrismaClient,kind:'reader'|'private',config:HostedConfig):PrismaClient{
  const transaction=async<T>(run:(tx:Prisma.TransactionClient)=>Promise<T>,options:{timeout?:number;maxWait?:number;isolationLevel?:Prisma.TransactionIsolationLevel}={})=>raw.$transaction(async tx=>{
    if(kind==='reader')await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3000ms'")
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout='500ms'")
    let checked:Promise<void>|undefined
    const ensure=()=>checked??=assertHostedProfileSession(tx,kind,config)
    // Let callers set READ ONLY/isolation/timeouts before their first data
    // statement. Guard at the first actual operation, on this same backend.
    const guarded=new Proxy(tx,{get(target,property){
      const value=Reflect.get(target,property)
      if(typeof property==='string'&&['$queryRaw','$queryRawUnsafe','$executeRaw','$executeRawUnsafe'].includes(property))return async(...args:unknown[])=>{
        const setup=property==='$executeRawUnsafe'&&typeof args[0]==='string'&&/^(?:SET TRANSACTION READ ONLY|SET LOCAL (?:statement_timeout|lock_timeout) ?= ?'[0-9]+ms')$/.test(args[0])
        if(!setup)await ensure()
        return (value as (...args:unknown[])=>Promise<unknown>).apply(target,args)
      }
      if(typeof property==='string'&&!property.startsWith('$')&&value&&typeof value==='object')return new Proxy(value,{get(model,method){const fn=Reflect.get(model,method);return typeof fn==='function'?async(...args:unknown[])=>{await ensure();return fn.apply(model,args)}:fn}})
      return typeof value==='function'?value.bind(target):value
    }}) as Prisma.TransactionClient
    return run(guarded)
  },{...options,timeout:Math.min(options.timeout??10000,10000),maxWait:Math.min(options.maxWait??500,500)})
  const rawMethods=new Set(['$queryRaw','$queryRawUnsafe','$executeRaw','$executeRawUnsafe'])
  return new Proxy(raw,{get(target,property){
    if(property==='$transaction')return (run:unknown,options?:unknown)=>{if(typeof run!=='function')throw Error('MCP_HOSTED_TRANSACTION_REFUSED');return transaction(run as (tx:Prisma.TransactionClient)=>Promise<unknown>,options as never)}
    if(typeof property==='string'&&rawMethods.has(property))return (...args:unknown[])=>transaction(tx=>(tx[property as keyof typeof tx] as (...args:unknown[])=>Promise<unknown>).apply(tx,args))
    const value=Reflect.get(target,property)
    if(typeof property==='string'&&!property.startsWith('$')&&value&&typeof value==='object')return new Proxy(value,{get(_model,method){const fn=Reflect.get(value,method);return typeof fn==='function'?(...args:unknown[])=>transaction(tx=>(tx[property as keyof typeof tx] as unknown as Record<PropertyKey,(...args:unknown[])=>Promise<unknown>>)[method].apply(tx[property as keyof typeof tx],args)):fn}})
    return typeof value==='function'?value.bind(target):value
  }}) as PrismaClient
}

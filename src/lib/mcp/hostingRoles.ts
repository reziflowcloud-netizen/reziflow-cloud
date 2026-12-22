import type {PrismaClient} from '@prisma/client'
export async function assertHostingRole(db:PrismaClient,expected:string,kind:'crm'|'private'){
  const [r]=await db.$queryRaw<{name:string;session:string;privileged:boolean;memberships:number}[]>`
    SELECT current_user AS name,session_user AS session,(rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) AS privileged,
      (SELECT count(*)::int FROM pg_auth_members WHERE member=r.oid) AS memberships FROM pg_roles r WHERE rolname=current_user`
  if(!r||r.name!==expected||r.session!==expected||r.privileged||r.memberships)throw Error('MCP_RUNTIME_ROLE_REFUSED')
  if(kind==='crm'){
    const [p]=await db.$queryRaw<{password:boolean;financial:boolean;write:boolean;ddl:boolean}[]>`
      SELECT has_column_privilege(current_user,'public."User"','password','SELECT') AS password,
      has_any_column_privilege(current_user,'public."Payment"','SELECT') AS financial,
      EXISTS (SELECT 1 FROM pg_tables t WHERE schemaname='public' AND (has_table_privilege(current_user,quote_ident(t.schemaname)||'.'||quote_ident(t.tablename),'INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(current_user,quote_ident(t.schemaname)||'.'||quote_ident(t.tablename),'INSERT,UPDATE'))) AS write,
      has_schema_privilege(current_user,'public','CREATE') AS ddl`
    if(p.password||p.financial||p.write||p.ddl)throw Error('MCP_CRM_READ_ROLE_REQUIRED')
    const allowed:Record<string,string[]>={Organization:['id','status'],User:['id','organizationId','role','restrictedAccess','sessionVersion'],Lead:['id','organizationId','createdAt','source','status','convertedClientId','convertedAt'],Client:['id','organizationId','createdAt'],Case:['id','organizationId','createdAt','status','documentsReady','clientId','serviceId'],Service:['id','organizationId'],Task:['id','organizationId','createdAt','status','dueDate']}
    const columns=await db.$queryRaw<{table:string;column:string}[]>`
      SELECT c.relname AS table,a.attname AS column FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
      WHERE c.relnamespace='public'::regnamespace AND c.relkind IN('r','p','v','m','f') AND a.attnum>0 AND NOT a.attisdropped
        AND has_column_privilege(current_user,c.oid,a.attnum,'SELECT') ORDER BY c.relname,a.attname LIMIT 5001`
    if(columns.length>5000||columns.some(c=>!allowed[c.table]?.includes(c.column)))throw Error('MCP_CRM_READ_ROLE_REQUIRED')
    const [sequences]=await db.$queryRaw<{extra:boolean}[]>`
      SELECT EXISTS(SELECT 1 FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='S'
        AND CASE WHEN relkind='S' THEN has_sequence_privilege(current_user,oid,'USAGE,SELECT,UPDATE') ELSE false END) AS extra`
    if(sequences.extra)throw Error('MCP_CRM_READ_ROLE_REQUIRED')
  }else{
    const [p]=await db.$queryRaw<{mutableRelease:boolean;mutableJournal:boolean;ddl:boolean}[]>`
      SELECT (has_table_privilege(current_user,'analytics_private."Release"','INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(current_user,'analytics_private."Release"','INSERT,UPDATE')) AS "mutableRelease",
      (has_table_privilege(current_user,'mcp_private."Journal"','UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(current_user,'mcp_private."Journal"','UPDATE')) AS "mutableJournal",
      (has_database_privilege(current_user,current_database(),'CREATE,TEMPORARY')
        OR EXISTS(SELECT 1 FROM pg_namespace n WHERE has_schema_privilege(current_user,n.oid,'CREATE'))) AS ddl`
    if(p.mutableRelease||p.mutableJournal||p.ddl)throw Error('MCP_PRIVATE_ROLE_REFUSED')
  }
}

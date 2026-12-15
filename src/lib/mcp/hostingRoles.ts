import type {PrismaClient} from '@prisma/client'
export async function assertHostingRole(db:PrismaClient,expected:string,kind:'crm'|'private'){
  const [r]=await db.$queryRaw<{name:string;session:string;privileged:boolean;memberships:number}[]>`
    SELECT current_user AS name,session_user AS session,(rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) AS privileged,
      (SELECT count(*)::int FROM pg_auth_members WHERE member=r.oid) AS memberships FROM pg_roles r WHERE rolname=current_user`
  if(!r||r.name!==expected||r.session!==expected||r.privileged||r.memberships)throw Error('MCP_RUNTIME_ROLE_REFUSED')
  if(kind==='crm'){
    const [p]=await db.$queryRaw<{password:boolean;financial:boolean;write:boolean;ddl:boolean}[]>`
      SELECT has_column_privilege(current_user,'public."User"','password','SELECT') AS password,
      has_table_privilege(current_user,'public."Payment"','SELECT') AS financial,
      EXISTS (SELECT 1 FROM pg_tables t WHERE schemaname='public' AND (has_table_privilege(current_user,quote_ident(t.schemaname)||'.'||quote_ident(t.tablename),'INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(current_user,quote_ident(t.schemaname)||'.'||quote_ident(t.tablename),'INSERT,UPDATE'))) AS write,
      has_schema_privilege(current_user,'public','CREATE') AS ddl`
    if(p.password||p.financial||p.write||p.ddl)throw Error('MCP_CRM_READ_ROLE_REQUIRED')
  }else{
    const [p]=await db.$queryRaw<{mutableRelease:boolean;mutableJournal:boolean;ddl:boolean}[]>`
      SELECT has_table_privilege(current_user,'analytics_private."Release"','UPDATE,DELETE,TRUNCATE') AS "mutableRelease",
      has_table_privilege(current_user,'mcp_private."Journal"','UPDATE,DELETE,TRUNCATE') AS "mutableJournal",
      (has_schema_privilege(current_user,'analytics_private','CREATE') OR has_schema_privilege(current_user,'mcp_private','CREATE')) AS ddl`
    if(p.mutableRelease||p.mutableJournal||p.ddl)throw Error('MCP_PRIVATE_ROLE_REFUSED')
  }
}

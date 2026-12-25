import {platformNames,requestMetadata,launcherNames} from './platform.mjs'
import {deny} from './protocol.mjs'

const name='legalhub_testrezidents_identity'
export function assertIdentityEnvironment(){
  const allowed=new Set([...launcherNames(),...platformNames,...requestMetadata,'NODE_ENV','PATH','HOME','NODE_EXTRA_CA_CERTS','SSL_CERT_FILE','SSL_CERT_DIR',
    'NEXT_TELEMETRY_DISABLED','AUTHORITY_DATABASE_URL','AUTHORITY_CONFIG','MCP_AUTHORITY_ENABLED',
    'VERCEL','VERCEL_ENV','VERCEL_TARGET_ENV','VERCEL_PROJECT_ID','VERCEL_DEPLOYMENT_ID','VERCEL_REGION',
    'VERCEL_URL','VERCEL_BRANCH_URL','VERCEL_PROJECT_PRODUCTION_URL','VERCEL_PROJECT_NAME'])
  if(Object.keys(process.env).some(k=>!allowed.has(k)))deny()
}
export async function identityRole(tx,c){
  const isolated=typeof __PILOT_TEST__!=='undefined'&&__PILOT_TEST__&&!process.env.VERCEL&&
    c.authorityOrigin==='https://localhost:3446'
  const edge=c.identity
  if(!edge||c.pilot!=='TestRezidents'||edge.role!==name||edge.bootstrap!=='10')deny()
  assertIdentityEnvironment()
  const [role]=await tx.$queryRaw`SELECT r.oid::text AS id,r.rolname::text AS name,
    current_database()::text AS dbname,d.oid::text AS dboid
    FROM pg_catalog.pg_roles r,pg_catalog.pg_database d,pg_catalog.pg_roles a,pg_catalog.pg_roles g
    WHERE d.datname=current_database() AND current_user=session_user AND r.rolname=current_user
    AND (${isolated}::boolean OR EXISTS(SELECT FROM pg_catalog.pg_stat_ssl
      WHERE pid=pg_backend_pid() AND ssl AND version IN ('TLSv1.2','TLSv1.3')))
    AND r.rolname=${name} AND r.oid::text=${edge.id} AND r.rolcanlogin AND r.rolconnlimit=2
    AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolinherit)
    AND a.oid::text=${edge.manager} AND a.rolname=${edge.managerName}
    AND a.rolcreaterole AND a.rolbypassrls AND a.rolcanlogin AND NOT a.rolsuper
    AND g.oid::text=${edge.bootstrap} AND g.rolname=${edge.bootstrapName} AND g.rolsuper
    AND (SELECT count(*) FROM pg_catalog.pg_auth_members WHERE member=r.oid OR roleid=r.oid)=1
    AND EXISTS(SELECT FROM pg_catalog.pg_auth_members WHERE roleid=r.oid AND member=a.oid
      AND grantor=g.oid AND admin_option AND NOT set_option AND NOT inherit_option)
    AND NOT has_database_privilege(r.oid,d.oid,'CREATE')
    AND NOT EXISTS(SELECT FROM pg_namespace n WHERE n.nspname NOT LIKE 'pg_temp_%'
      AND has_schema_privilege(r.oid,n.oid,'CREATE'))
    AND (SELECT count(*) FROM pg_class t JOIN pg_policy p ON p.polrelid=t.oid
      WHERE t.oid IN ('public."User"'::regclass,'public."Organization"'::regclass)
      AND t.relrowsecurity AND t.relowner<>r.oid AND row_security_active(t.oid)
      AND p.polname='lh_identity_limit' AND p.polcmd='r' AND NOT p.polpermissive
      AND p.polroles=ARRAY[r.oid] AND pg_get_expr(p.polqual,t.oid)=CASE WHEN t.relname='User'
        THEN format('((id = %s) AND ("organizationId" = %L::text))',${c.pin.id}::int,${c.pin.organizationId}::text)
        ELSE format('(id = %L::text)',${c.pin.organizationId}::text) END)=2
    AND NOT EXISTS(SELECT FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace
      WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%'
      AND has_schema_privilege(r.oid,n.oid,'USAGE') AND
        (t.relowner=r.oid OR CASE WHEN t.relkind='S' THEN has_sequence_privilege(r.oid,t.oid,'USAGE,UPDATE,SELECT')
         WHEN t.relkind IN ('r','p','v','m','f') THEN
           has_table_privilege(r.oid,t.oid,'DELETE,TRUNCATE,TRIGGER') OR
           has_any_column_privilege(r.oid,t.oid,'INSERT,UPDATE,REFERENCES') OR
           EXISTS(SELECT FROM pg_attribute col WHERE col.attrelid=t.oid AND col.attnum>0 AND NOT col.attisdropped
             AND has_column_privilege(r.oid,t.oid,col.attnum,'SELECT')
             AND NOT ((t.oid='public."User"'::regclass AND col.attname IN ('id','organizationId','role','restrictedAccess','sessionVersion'))
                 OR (t.oid='public."Organization"'::regclass AND col.attname IN ('id','status'))))
         ELSE false END))
    AND NOT EXISTS(SELECT FROM pg_proc f WHERE f.pronamespace='public'::regnamespace
      AND f.prosecdef AND has_function_privilege(r.oid,f.oid,'EXECUTE'))`
  if(!role)deny()
  return role
}

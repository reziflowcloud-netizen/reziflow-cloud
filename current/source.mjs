// The esbuild authority build always defines __PILOT_TEST__. Only the isolated
// unbundled local harness can select a disposable non-TLS PostgreSQL target.
async function fixtureMode(db){
  if(process.env.VERCEL)return null
  const [row]=await db.$queryRaw`SELECT current_user::text AS name
    WHERE current_database()='current_fixture' AND inet_server_addr()='127.0.0.1'::inet`
  return row?.name
}
const local=typeof __PILOT_TEST__==='undefined'?fixtureMode:null

export async function assertCurrentSource(db){
  const synthetic=await local?.(db)
  if(synthetic==='synthetic')return
  const [role]=await db.$queryRaw`SELECT r.oid::text AS id FROM pg_catalog.pg_roles r
    WHERE current_user=session_user AND current_user='legalhub_testrezidents_current'
      AND current_schema()='legalhub_current' AND r.rolname=current_user AND r.rolcanlogin
      AND r.rolconnlimit=2 AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolinherit)
      AND NOT EXISTS (SELECT FROM pg_catalog.pg_auth_members WHERE member=r.oid)
      AND (${synthetic==='legalhub_testrezidents_current'}::boolean OR EXISTS(
        SELECT FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl AND version IN ('TLSv1.2','TLSv1.3')))`
  if(!role)throw Error('CRM_DETAIL_REFUSED')
}
export async function staffScopeEnabled(db,organizationId){
  const [row]=await db.$queryRaw`SELECT (settings->'staffScopeFilterEnabled') IS DISTINCT FROM 'false'::jsonb AS enabled
      FROM "Organization" WHERE id=${organizationId}`
  return row?.enabled===true
}

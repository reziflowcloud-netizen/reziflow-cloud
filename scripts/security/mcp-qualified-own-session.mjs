// NEW8034198789 own-session technical metadata only. No other sessions/business rows.
import {ownMetadataSql} from './mcp-own-session-probe.mjs';
export {ownMetadataSql};
export const technicalRightsSql = `WITH target AS (
 SELECT c.oid,c.relrowsecurity,c.relkind,n.nspname
 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE c.relkind IN ('r','p') AND (
 ($1='private' AND n.nspname IN ('analytics_private','mcp_private')) OR
 ($1='auth' AND n.nspname='public' AND c.relname IN ('User','Organization')) OR
 ($1='reader' AND n.nspname='public' AND c.relname IN ('Organization','User','Lead','Client','Case','Service','Task')))
), pol AS (
 SELECT p.* FROM pg_catalog.pg_policy p JOIN target t ON t.oid=p.polrelid
 WHERE 0=ANY(p.polroles) OR (SELECT oid FROM pg_catalog.pg_roles WHERE rolname=current_user)=ANY(p.polroles)
) SELECT (SELECT count(*)::int FROM target) AS tables_observed,
 (SELECT count(*)::int FROM target WHERE has_table_privilege(current_user,oid,'SELECT')) AS table_select_count,
 (SELECT count(*)::int FROM pg_catalog.pg_attribute a JOIN target t ON t.oid=a.attrelid WHERE a.attnum>0 AND NOT a.attisdropped AND has_column_privilege(current_user,a.attrelid,a.attnum,'SELECT')) AS column_select_count,
 (SELECT count(*)::int FROM target WHERE has_table_privilege(current_user,oid,'INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege(current_user,oid,'INSERT,UPDATE')) AS write_privilege_count,
 (SELECT count(*)::int FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind='S' AND (($1='private' AND n.nspname IN ('analytics_private','mcp_private')) OR ($1 IN ('auth','reader') AND n.nspname='public')) AND has_sequence_privilege(current_user,c.oid,'USAGE,SELECT,UPDATE')) AS sequence_privilege_count,
 (SELECT count(*)::int FROM target WHERE relrowsecurity) AS rls_enabled_count,
 (SELECT count(*)::int FROM pol) AS applicable_policy_count,
 (SELECT count(*)::int FROM pol WHERE 0=ANY(polroles)) AS public_applicable_policy_count,
 (SELECT count(*)::int FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace WHERE p.prosecdef AND n.nspname NOT IN ('pg_catalog','information_schema') AND has_function_privilege(current_user,p.oid,'EXECUTE')) AS security_definer_executable_count`;
export function projectTechnicalRights(row) {
 const keys=['tables_observed','table_select_count','column_select_count','write_privilege_count','sequence_privilege_count','rls_enabled_count','applicable_policy_count','public_applicable_policy_count','security_definer_executable_count'];
 if(keys.some(k=>!Number.isInteger(row[k])||row[k]<0||row[k]>100000)) throw Error('TECHNICAL_METADATA_SHAPE_REFUSED');
 return Object.fromEntries([...keys.map(k=>[k,row[k]]),['assessment','OBSERVED_COUNTS_NOT_FULL_RIGHTS_OR_POLICY_QUALIFICATION'],['availableAggregateHeadroom','UNKNOWN']]);
}
export async function inspectOwnSession(db, expected) {
  return db.$transaction(async tx => {
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
    await tx.$executeRawUnsafe('SET LOCAL search_path=pg_catalog,pg_temp');
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3000ms'");
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout='500ms'");
    await tx.$executeRawUnsafe("SET LOCAL idle_in_transaction_session_timeout='5000ms'");
    const rows = await tx.$queryRawUnsafe(ownMetadataSql);
    if (rows.length !== 1) return { status: 'STOP', blocker: 'OWN_METADATA_SHAPE_REFUSED' };
    const r = rows[0];
    const identity = r.current_role === expected.role && r.session_role === expected.role && r.database_name === expected.database;
    const readOnly = r.read_only === 'on';
    const backendTls = r.backend_tls === true && ['TLSv1.2','TLSv1.3'].includes(r.tls_version);
    const narrowRole = r.rolcanlogin === true && !r.rolinherit && !r.rolsuper && !r.rolcreatedb && !r.rolcreaterole && !r.rolreplication && !r.rolbypassrls && r.incoming_memberships === 0 && r.outgoing_memberships === 0;
    const safe = { identityMatches: identity, readOnly, backendTls, narrowRole,
      ownRoleLimitKnown: Number.isInteger(r.rolconnlimit) && r.rolconnlimit > 0,
      serverConfigurationObserved: /^\d+$/.test(r.server_max) && /^\d+$/.test(r.super_reserved),
      fleetCapacity: 'UNKNOWN', otherSessionsRead: false };
    if (!identity || !readOnly || !backendTls || !narrowRole) return { ...safe, status: 'STOP', blocker: 'OWN_SESSION_BINDING_REFUSED' };
    if (!r.physical_metadata_available) return { ...safe, status: 'UNKNOWN', physicalBinding: 'UNKNOWN', blocker: 'PHYSICAL_METADATA_PERMISSION_UNAVAILABLE' };
    const binding = await tx.$queryRawUnsafe(`SELECT encode(sha256(convert_to(s.system_identifier::text||':'||d.oid::text,'UTF8')),'hex') AS binding FROM pg_catalog.pg_control_system() s CROSS JOIN pg_catalog.pg_database d WHERE d.datname=current_database()`);
    if (binding.length !== 1 || binding[0].binding !== expected.binding) return { ...safe, status: 'STOP', physicalBinding: 'FAIL', blocker: 'PHYSICAL_TARGET_MISMATCH' };
    const technical = await tx.$queryRawUnsafe(technicalRightsSql, expected.purpose === 'private-runtime' ? 'private' : expected.purpose === 'web-auth' ? 'auth' : 'reader');
    if(technical.length !== 1) return {...safe,status:'STOP',blocker:'TECHNICAL_METADATA_SHAPE_REFUSED'};
    const technicalRights={...projectTechnicalRights(technical[0]),observedLimits:{ownRoleLimit:r.rolconnlimit,postgresServerMaximum:Number(r.server_max),superuserReserved:Number(r.super_reserved),reserved:r.reserved===null?null:Number(r.reserved)}};
    return { ...safe, status: 'PASS', physicalBinding: 'PASS', blocker: null, technicalRights };
  }, { maxWait: 5000, timeout: 5000 });
}

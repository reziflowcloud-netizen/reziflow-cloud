// One approved existing identity only. No business rows, other sessions or writes.
import { readFileSync, lstatSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { compareCaCertificateSets } from './mcp-ca-certificate-set.mjs';

export const ownMetadataSql = `SELECT current_user::text AS current_role,
 session_user::text AS session_role, current_database()::text AS database_name,
 current_setting('transaction_read_only') AS read_only,
 current_setting('server_version_num') AS server_version,
 current_setting('max_connections') AS server_max,
 current_setting('superuser_reserved_connections') AS super_reserved,
 current_setting('reserved_connections',true) AS reserved,
 (SELECT ssl FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid()) AS backend_tls,
 (SELECT version FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls_version,
 r.rolcanlogin,r.rolinherit,r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolreplication,r.rolbypassrls,
 r.rolconnlimit,
 (SELECT count(*)::int FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid) AS incoming_memberships,
 (SELECT count(*)::int FROM pg_catalog.pg_auth_members m WHERE m.roleid=r.oid) AS outgoing_memberships,
 has_function_privilege(current_user,'pg_catalog.pg_control_system()','EXECUTE') AS physical_metadata_available
 FROM pg_catalog.pg_roles r WHERE r.rolname=current_user`;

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
    return { ...safe, status: 'PASS', physicalBinding: 'PASS', blocker: null };
  }, { maxWait: 1000, timeout: 5000 });
}

async function main() {
  let db;
  let connectionRequested = false;
  try {
    let input = '';
    for await (const chunk of process.stdin) { input += chunk; if (Buffer.byteLength(input) > 32768) throw Error('INPUT_REFUSED'); }
    const p = JSON.parse(input); input = '';
    if (p.approval !== '8027322151' || p.window !== '8010981047-readonly-topology-v1' || !Number.isSafeInteger(p.deadline) || Date.now() >= p.deadline || p.deadline - Date.now() > 1800000) throw Error('WINDOW_REFUSED');
    const u = new URL(p.url);
    if (!p.role || !/^[a-f0-9]{64}$/.test(p.binding) || decodeURIComponent(u.username) !== p.poolerUser || !u.password || u.pathname !== '/postgres' || u.hostname !== p.host || u.port !== p.port || u.searchParams.get('sslmode') !== 'require' || u.searchParams.get('sslaccept') !== 'strict' || u.searchParams.get('connection_limit') !== '1' || u.searchParams.get('connect_timeout') !== '3' || u.searchParams.get('socket_timeout') !== '5' || u.searchParams.get('sslcert') !== p.caFile) throw Error('APPROVED_ROUTE_REFUSED');
    if (lstatSync(p.caFile).isSymbolicLink() || lstatSync(p.approvedCaFile).isSymbolicLink()) throw Error('CA_PIN_REFUSED');
    const caSet = compareCaCertificateSets(readFileSync(p.caFile), readFileSync(p.approvedCaFile));
    if (!caSet.derSetEqual || caSet.actualFileSha256 !== p.caSha256 || caSet.approvedFileSha256 !== p.approvedCaSha256) throw Error('CA_PIN_REFUSED');
    const require = createRequire(pathToFileURL(p.prismaPackage));
    const { PrismaClient } = require('@prisma/client');
    db = new PrismaClient({ datasourceUrl: u.href, log: [] });
    connectionRequested = true;
    const result = await inspectOwnSession(db, { role: p.role, database: 'postgres', binding: p.binding });
    process.stdout.write(JSON.stringify({ kind: 'private-runtime-own-session', connectionRequested, ...result }));
  } catch (error) {
    const code = typeof error?.code === 'string' && /^(?:P[0-9]{4}|[0-9A-Z]{5})$/.test(error.code) ? error.code : null;
    process.stdout.write(JSON.stringify({ kind: 'private-runtime-own-session', status: 'UNKNOWN', blocker: 'OWN_SESSION_PROBE_REFUSED', connectionRequested, driverCode: code }));
  } finally { if (db) { try { await db.$disconnect(); } catch { /* No raw driver error outside the sanitized boundary. */ } } }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

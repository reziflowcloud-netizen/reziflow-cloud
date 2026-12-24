import {ownMetadataSql} from './mcp-own-session-probe.mjs'

// Closed vocabulary. Incoming means the subject is a member, outgoing means it has members.
const terms = [
  ['rolcanlogin','LOGIN',true], ['rolinherit','INHERIT',false],
  ['rolsuper','SUPERUSER',false], ['rolcreatedb','CREATEDB',false],
  ['rolcreaterole','CREATEROLE',false], ['rolreplication','REPLICATION',false],
  ['rolbypassrls','BYPASSRLS',false], ['incoming_memberships','MEMBER_OF',0],
  ['outgoing_memberships','HAS_MEMBERS',0],
]
export function roleReasons(row) {
  const reasons = []
  for (const [field,code,expected] of terms) {
    if (!row || !Object.hasOwn(row,field)) { reasons.push(code+'_MISSING'); continue }
    const value = row[field]
    const valid = expected === 0 ? Number.isSafeInteger(value) && value >= 0 : typeof value === 'boolean'
    if (!valid) reasons.push(code+'_INVALID')
    else if (value !== expected) reasons.push(code+'_REFUSED')
  }
  return reasons.length ? reasons : ['ROLE_TERMS_PASS']
}

// Terminal diagnostic only. No driver construction, physical probe or activation path.
export async function diagnoseRoleV2(db, expected) {
  try {
    return await db.$transaction(async tx => {
      for (const sql of ['SET TRANSACTION READ ONLY','SET LOCAL search_path=pg_catalog,pg_temp',
        "SET LOCAL statement_timeout='3000ms'","SET LOCAL lock_timeout='500ms'",
        "SET LOCAL idle_in_transaction_session_timeout='5000ms'"]) await tx.$executeRawUnsafe(sql)
      const rows = await tx.$queryRawUnsafe(ownMetadataSql)
      if (rows.length !== 1) return ['ROW_COUNT_REFUSED']
      const r = rows[0]
      if (!expected?.role || !expected.database || r.current_role !== expected.role ||
          r.session_role !== expected.role || r.database_name !== expected.database ||
          r.read_only !== 'on' || r.backend_tls !== true ||
          !['TLSv1.2','TLSv1.3'].includes(r.tls_version)) return ['SESSION_REFUSED']
      return roleReasons(r)
    }, {maxWait:5000,timeout:5000})
  } catch { return ['METADATA_UNAVAILABLE'] }
}

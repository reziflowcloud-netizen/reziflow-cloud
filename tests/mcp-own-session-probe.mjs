import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectOwnSession, ownMetadataSql } from '../scripts/security/mcp-own-session-probe.mjs';

const expected = {
  role: 'synthetic_existing_runtime',
  database: 'synthetic_private_database',
  binding: 'a'.repeat(64),
};
const ownRow = {
  current_role: expected.role,
  session_role: expected.role,
  database_name: expected.database,
  read_only: 'on',
  server_version: '170000',
  server_max: '60',
  super_reserved: '3',
  reserved: '0',
  backend_tls: true,
  tls_version: 'TLSv1.3',
  rolcanlogin: true,
  rolinherit: false,
  rolsuper: false,
  rolcreatedb: false,
  rolcreaterole: false,
  rolreplication: false,
  rolbypassrls: false,
  rolconnlimit: 2,
  incoming_memberships: 0,
  outgoing_memberships: 0,
  physical_metadata_available: true,
};

function fixture({ row = ownRow, rows, binding = expected.binding } = {}) {
  const statements = [];
  const queries = [];
  let transactionOptions;
  const db = {
    async $transaction(run, options) {
      transactionOptions = options;
      return run({
        async $executeRawUnsafe(sql) { statements.push(sql); },
        async $queryRawUnsafe(sql) {
          queries.push(sql);
          return queries.length === 1 ? rows ?? [row] : [{ binding }];
        },
      });
    },
  };
  return { db, statements, queries, options: () => transactionOptions };
}

function assertNoTargetValues(result, privateValues = []) {
  const text = JSON.stringify(result);
  for (const value of [expected.role, expected.database, expected.binding, ...privateValues]) {
    assert.equal(text.includes(value), false, 'Public result must not contain connection identity or binding values');
  }
  assert.equal(result.otherSessionsRead, false);
  assert.equal(result.fleetCapacity, 'UNKNOWN');
}

test('own-session success exposes only safe facts and keeps the transaction read-only and bounded', async () => {
  const f = fixture();
  const result = await inspectOwnSession(f.db, expected);
  assert.equal(result.status, 'PASS');
  assert.equal(result.physicalBinding, 'PASS');
  assert.equal(result.identityMatches, true);
  assert.equal(result.backendTls, true);
  assert.equal(result.narrowRole, true);
  assert.deepEqual(f.options(), { maxWait: 1000, timeout: 5000 });
  assert.deepEqual(f.statements, [
    'SET TRANSACTION READ ONLY',
    'SET LOCAL search_path=pg_catalog,pg_temp',
    "SET LOCAL statement_timeout='3000ms'",
    "SET LOCAL lock_timeout='500ms'",
    "SET LOCAL idle_in_transaction_session_timeout='5000ms'",
  ]);
  assert.equal(f.queries.length, 2);
  assert.match(ownMetadataSql, /pg_stat_ssl WHERE pid=pg_backend_pid\(\)/);
  assert.match(ownMetadataSql, /pg_roles r WHERE r\.rolname=current_user/);
  assert.match(ownMetadataSql, /m\.member=r\.oid/);
  assert.match(ownMetadataSql, /m\.roleid=r\.oid/);
  for (const sql of f.queries) {
    assert.doesNotMatch(sql, /pg_stat_activity|\b(?:INSERT|UPDATE|DELETE|TRUNCATE|CREATE|GRANT|ALTER)\b/i);
    assert.doesNotMatch(sql, /"(?:User|Organization|Lead|Client|Case|Task)"|analytics_private|mcp_private/);
  }
  assertNoTargetValues(result);
});

test('foreign role, session identity, or target database stops before physical metadata access', async () => {
  for (const key of ['current_role', 'session_role', 'database_name']) {
    const foreign = 'synthetic_foreign_' + key;
    const f = fixture({ row: { ...ownRow, [key]: foreign } });
    const result = await inspectOwnSession(f.db, expected);
    assert.equal(result.status, 'STOP', key);
    assert.equal(result.blocker, 'OWN_SESSION_BINDING_REFUSED');
    assert.equal(result.identityMatches, false);
    assert.equal(f.queries.length, 1, 'No physical query after an identity mismatch');
    assertNoTargetValues(result, [foreign]);
  }
});

test('missing backend TLS, unsupported TLS, or writable transaction stops before physical metadata', async () => {
  for (const change of [{ backend_tls: false }, { tls_version: 'TLSv1.1' }, { read_only: 'off' }]) {
    const f = fixture({ row: { ...ownRow, ...change } });
    const result = await inspectOwnSession(f.db, expected);
    assert.equal(result.status, 'STOP');
    assert.equal(result.blocker, 'OWN_SESSION_BINDING_REFUSED');
    assert.equal(f.queries.length, 1);
    assertNoTargetValues(result);
  }
});

test('privileged, inheriting, non-login, or member role cannot pass narrow-runtime eligibility', async () => {
  for (const change of [
    { rolsuper: true }, { rolcreatedb: true }, { rolcreaterole: true },
    { rolreplication: true }, { rolbypassrls: true }, { rolinherit: true },
    { rolcanlogin: false }, { incoming_memberships: 1 }, { outgoing_memberships: 1 },
  ]) {
    const f = fixture({ row: { ...ownRow, ...change } });
    const result = await inspectOwnSession(f.db, expected);
    assert.equal(result.status, 'STOP', JSON.stringify(change));
    assert.equal(result.narrowRole, false);
    assert.equal(f.queries.length, 1);
    assertNoTargetValues(result);
  }
});

test('missing physical-metadata permission remains UNKNOWN without reading physical identity or substituting a role', async () => {
  const f = fixture({ row: { ...ownRow, physical_metadata_available: false } });
  const result = await inspectOwnSession(f.db, expected);
  assert.equal(result.status, 'UNKNOWN');
  assert.equal(result.physicalBinding, 'UNKNOWN');
  assert.equal(result.blocker, 'PHYSICAL_METADATA_PERMISSION_UNAVAILABLE');
  assert.equal(f.queries.length, 1);
  assertNoTargetValues(result);
});

test('physical target mismatch stops without returning either target fingerprint', async () => {
  const foreignBinding = 'b'.repeat(64);
  const f = fixture({ binding: foreignBinding });
  const result = await inspectOwnSession(f.db, expected);
  assert.equal(result.status, 'STOP');
  assert.equal(result.physicalBinding, 'FAIL');
  assert.equal(result.blocker, 'PHYSICAL_TARGET_MISMATCH');
  assert.equal(f.queries.length, 2);
  assertNoTargetValues(result, [foreignBinding]);
});

test('missing or ambiguous own-role metadata stops before any physical query', async () => {
  for (const rows of [[], [ownRow, ownRow]]) {
    const f = fixture({ rows });
    const result = await inspectOwnSession(f.db, expected);
    assert.deepEqual(result, { status: 'STOP', blocker: 'OWN_METADATA_SHAPE_REFUSED' });
    assert.equal(f.queries.length, 1);
    assert.equal(JSON.stringify(result).includes(expected.role), false);
  }
});

#!/usr/bin/env bash
# GitHub disposable Linux runner only. CRM accepts Unix sockets inside a 0700 directory only.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "$(id -u)" != 0
export PATH="$(pg_config --bindir):$PATH"
unset DATABASE_URL DIRECT_URL PGHOST PGUSER PGPASSWORD PGPORT PGDATABASE
umask 077
root=$(mktemp -d /tmp/lh-XXXXXX)
export FIXTURE_ROOT="$root"
cleanup(){
  for cluster in crm private; do
    if test -f "$root/$cluster/postmaster.pid"; then pg_ctl -D "$root/$cluster" -m fast -w stop >/dev/null; fi
    test ! -f "$root/$cluster/postmaster.pid"
  done
  echo SPLIT_CLUSTERS_STOPPED
}
trap cleanup EXIT
mkdir "$root/socket" "$root/ledger"
for db in crm private; do
  initdb -D "$root/$db" -U synthetic --auth-local=trust --auth-host=scram-sha-256 --no-locale -E UTF8 >/dev/null
done
openssl req -new -x509 -nodes -newkey rsa:2048 -days 1 -subj /CN=FixtureCA -keyout "$root/ca.key" -out "$root/ca.crt" 2>/dev/null
for role in postgres gateway authority worker proxy; do
  openssl req -new -nodes -newkey rsa:2048 -subj "/CN=$role" -keyout "$root/$role.key" -out "$root/$role.csr" 2>/dev/null
  printf 'subjectAltName=IP:127.0.0.1,DNS:localhost\nextendedKeyUsage=serverAuth,clientAuth\n' > "$root/ext"
  openssl x509 -req -in "$root/$role.csr" -CA "$root/ca.crt" -CAkey "$root/ca.key" -CAcreateserial -days 1 -extfile "$root/ext" -out "$root/$role.crt" 2>/dev/null
done
cp "$root/ca.crt" tests/durable/public-ca.crt
chmod 644 tests/durable/public-ca.crt
printf "log_connections=on\nlog_disconnections=on\n" >> "$root/crm/postgresql.conf"
echo "listen_addresses=''" >> "$root/crm/postgresql.conf"
cat >> "$root/private/postgresql.conf" <<EOF
listen_addresses='127.0.0.1'
max_connections=60
superuser_reserved_connections=3
log_line_prefix='%c '
ssl=on
ssl_key_file='$root/postgres.key'
ssl_cert_file='$root/postgres.crt'
log_connections=on
log_disconnections=on
log_statement='none'
log_min_error_statement=panic
EOF
pg_ctl -D "$root/crm" -l "$root/crm.log" -o "-p 25431 -k $root/socket" -w start
pg_ctl -D "$root/private" -l "$root/private.log" -o "-p 25432 -k $root/ledger" -w start
createdb -h "$root/socket" -p 25431 -U synthetic crm_fixture
createdb -h "$root/ledger" -p 25432 -U synthetic private_fixture
DATABASE_URL="postgresql://synthetic@localhost:25431/crm_fixture?host=$root/socket" node node_modules/prisma/build/index.js migrate deploy >"$root/migrations.log"
psql -X -v ON_ERROR_STOP=1 -h "$root/socket" -p 25431 -U synthetic crm_fixture <<'SQL'
CREATE ROLE fixture_decider LOGIN NOINHERIT CONNECTION LIMIT 2;
CREATE ROLE fixture_login LOGIN NOINHERIT CONNECTION LIMIT 1;
GRANT SELECT (id,"organizationId",role,"restrictedAccess","sessionVersion") ON "User" TO fixture_decider;
GRANT SELECT (id,email,password,"organizationId",role,"restrictedAccess","sessionVersion") ON "User" TO fixture_login;
GRANT SELECT (id,status) ON "Organization" TO fixture_decider;
SQL
psql -X -v ON_ERROR_STOP=1 -v authority=fixture_decider -h "$root/socket" -p 25431 -U synthetic crm_fixture -f tests/durable/state.sql
openssl rand -hex 32 > "$root/runtime"
openssl rand -hex 32 > "$root/publisher"
{
  printf "CREATE ROLE fixture_runtime LOGIN NOINHERIT CONNECTION LIMIT 2 PASSWORD '%s';\n" "$(cat "$root/runtime")"
  printf "CREATE ROLE fixture_publisher LOGIN NOINHERIT CONNECTION LIMIT 1 PASSWORD '%s';\n" "$(cat "$root/publisher")"
  cat scripts/security/mcp-private-store.sql
  echo 'CREATE ROLE dedicated_controller LOGIN CREATEROLE NOINHERIT BYPASSRLS;'
  echo 'CREATE ROLE extra_login LOGIN NOINHERIT;'
  echo 'GRANT EXECUTE ON FUNCTION pg_catalog.pg_control_system() TO fixture_runtime,fixture_publisher;'
} | psql -X -v ON_ERROR_STOP=1 -v runtime_role=fixture_runtime -v publisher_role=fixture_publisher -h "$root/ledger" -p 25432 -U synthetic private_fixture >"$root/setup.log"
psql -X -v ON_ERROR_STOP=1 -h "$root/ledger" -p 25432 -U synthetic private_fixture -c 'CREATE ROLE fixture_delivery NOLOGIN'
psql -X -v ON_ERROR_STOP=1 -h "$root/ledger" -p 25432 -U synthetic private_fixture -v reader=fixture_runtime -v writer=fixture_delivery -f serving/review/receipts.sql
export NODE_EXTRA_CA_CERTS="$PWD/tests/durable/public-ca.crt"
timeout 90 node tests/managed/direct.mjs
python3 tests/managed/measure.py "$root/private.log"

if grep -Eq 'assertIsolatedReview|UNPROVEN_ADMIN_CUSTODY' serving/out/mcp/index.mjs; then exit 1; fi
echo OLD_REVIEW_EXCLUDED_PASS
node --test tests/mcp-eligibility-source.mjs
node node_modules/typescript/bin/tsc --noEmit

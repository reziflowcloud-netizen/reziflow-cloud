#!/usr/bin/env bash
# CI-only unit of work. No outside hosts, passwords or migrations.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "$(id -u)" != 0
export PATH="$(pg_config --bindir):$PATH"
unset DATABASE_URL DIRECT_URL PGHOST PGUSER PGPASSWORD PGPORT PGDATABASE
umask 077
export NATIVE_ROOT=$(mktemp -d /tmp/lh-native-XXXXXX)
cleanup(){
  for name in crm ledger; do
    if test -f "$NATIVE_ROOT/$name/postmaster.pid"; then
      pg_ctl -D "$NATIVE_ROOT/$name" -m fast -w stop >/dev/null
    fi
    test ! -f "$NATIVE_ROOT/$name/postmaster.pid"
  done
  echo NATIVE_CLUSTERS_STOPPED
}
trap cleanup EXIT
for name in crm ledger; do
  dir="$NATIVE_ROOT/$name"
  initdb -D "$dir" -U synthetic --auth-local=trust --auth-host=reject --no-locale -E UTF8 >/dev/null
  echo "listen_addresses=''" >> "$dir/postgresql.conf"
  pg_ctl -D "$dir" -l "$NATIVE_ROOT/$name.log" -o "-p 25439 -k $dir" -w start >/dev/null
done
psql -X -v ON_ERROR_STOP=1 -U synthetic -h "$NATIVE_ROOT/crm" -p 25439 -d postgres <<'SQL' >/dev/null
CREATE ROLE app_runtime LOGIN NOINHERIT;
CREATE TABLE "Organization"(id text PRIMARY KEY,status text);
CREATE TABLE "User"(id int PRIMARY KEY,"organizationId" text REFERENCES "Organization",role text,"restrictedAccess" boolean,"sessionVersion" int);
INSERT INTO "Organization" VALUES ('A','active'),('B','active');
INSERT INTO "User" VALUES (1,'A','admin',false,2),(2,'B','admin',false,2);
GRANT SELECT ON "User","Organization" TO app_runtime;
SQL
{
  echo 'CREATE ROLE native_runtime LOGIN NOINHERIT CONNECTION LIMIT 2;'
  echo 'CREATE ROLE native_publisher NOLOGIN;'
  cat scripts/security/mcp-private-store.sql
  echo "INSERT INTO mcp_private.\"Organization\" VALUES ('A',true,1,'aggregate-v1','ref',now());"
} | psql -X -v ON_ERROR_STOP=1 -U synthetic -h "$NATIVE_ROOT/ledger" -p 25439 -d postgres -v runtime_role=native_runtime -v publisher_role=native_publisher >/dev/null
timeout 35 node tests/managed/native.mjs

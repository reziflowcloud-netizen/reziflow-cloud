#!/usr/bin/env bash
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "$(id -u)" != 0
export PATH="$(pg_config --bindir):$PATH"
unset DATABASE_URL DIRECT_URL PGHOST PGUSER PGPASSWORD PGPORT PGDATABASE PGSERVICE PGOPTIONS
umask 077
root=$(mktemp -d /tmp/lh-bridge-XXXXXX)
mkdir "$root/socket"
initdb -D "$root/db" -U synthetic --auth-local=trust --auth-host=reject --no-locale -E UTF8 >/dev/null
echo "listen_addresses=''" >> "$root/db/postgresql.conf"
pg_ctl -D "$root/db" -l "$root/db.log" -o "-p 25436 -k $root/socket" -w start
trap 'pg_ctl -D "$root/db" -m fast -w stop && echo BRIDGE_STOPPED' EXIT
export PGHOST="$root/socket" PGPORT=25436 PGUSER=synthetic
createdb bridge_disposable
export PGDATABASE=bridge_disposable
sql(){ psql -X -v ON_ERROR_STOP=1 -v authority=auth_role -v tenant=a -v actor=1 "$@"; }
refuse(){ if sql "$@" >"$root/denied" 2>&1; then echo UNEXPECTED_SUCCESS; exit 1; fi; }
sql <<'SQL'
CREATE ROLE auth_role LOGIN NOINHERIT CONNECTION LIMIT 2;
CREATE ROLE outsider LOGIN NOINHERIT;
REVOKE TEMPORARY ON DATABASE bridge_disposable FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE TABLE "Organization"(id text PRIMARY KEY,status text);
CREATE TABLE "User"(id int PRIMARY KEY,"organizationId" text,role text,"restrictedAccess" boolean,"sessionVersion" int,password text);
INSERT INTO "Organization" VALUES ('a','active'),('b','active');
INSERT INTO "User" VALUES (1,'a','admin',false,2,'hidden'),(2,'a','admin',false,2,'hidden'),(3,'b','admin',false,2,'hidden');
CREATE SCHEMA bridge;
CREATE TABLE bridge.sentinel AS SELECT 42 AS value;
SQL
refuse -f serving/state.sql
test "$(sql -Atc 'SELECT value FROM bridge.sentinel')" = 42
sql -c 'ALTER SCHEMA bridge RENAME TO preexisting'
refuse -v tenant=b -f serving/state.sql
sql -c 'GRANT SELECT(password) ON "User" TO auth_role'
refuse -f serving/state.sql
sql -c 'REVOKE SELECT(password) ON "User" FROM auth_role'
sql -f serving/state.sql
refuse -f serving/state.sql
echo COLLISION_AND_EXCESS_GRANTS_PASS
for query in 'SELECT password FROM public."User"' 'SELECT id FROM public."User"' 'SELECT id FROM public."Organization"' 'UPDATE bridge."User" SET role=NULL' 'SELECT * FROM bridge.installation' 'TRUNCATE bridge.state' 'UPDATE bridge.state SET key=NULL' 'CREATE TABLE bridge.x(i int)'; do
  refuse -U auth_role -c "$query"
done
refuse -U outsider -c 'SELECT * FROM bridge.state'
refuse -U outsider -c 'SELECT * FROM bridge."User"'
test "$(sql -U auth_role -Atc 'SELECT id FROM bridge."User"')" = 1
test "$(sql -U auth_role -Atc 'SELECT id FROM bridge."Organization"')" = a
echo ISOLATION_PASS
timeout 30 node tests/bridge/check.mjs
before=$(sql -Atc 'SELECT md5(string_agg(s::text,chr(10) ORDER BY key)) FROM bridge.state s')
test -n "$before"
refuse -v authority=outsider -f serving/state-rollback.sql
sql -f serving/state-rollback.sql
refuse -U auth_role -c 'SELECT * FROM bridge_retired.state'
refuse -U auth_role -c 'SELECT * FROM bridge_retired."User"'
refuse -f serving/state.sql
test "$before" = "$(sql -Atc 'SELECT md5(string_agg(s::text,chr(10) ORDER BY key)) FROM bridge_retired.state s')"
test "$(sql -Atc 'SELECT count(*) FROM public."User"')" = 3
test "$(sql -Atc 'SELECT value FROM preexisting.sentinel')" = 42
echo ROLLBACK_RETAINED_PASS

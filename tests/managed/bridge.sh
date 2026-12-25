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
createdb isolated_review
export PGDATABASE=isolated_review
psql -X -v ON_ERROR_STOP=1 <<'SQL'
CREATE ROLE bridge_control LOGIN CREATEROLE NOINHERIT;
CREATE ROLE outsider LOGIN NOINHERIT;
CREATE ROLE managed_manager LOGIN CREATEROLE BYPASSRLS NOINHERIT;
-- A managed creator acquires an ADMIN-only edge to each role it creates.
SET SESSION AUTHORIZATION managed_manager;
SET createrole_self_grant='';
CREATE ROLE managed_child LOGIN CREATEROLE NOINHERIT;
RESET SESSION AUTHORIZATION;
REVOKE TEMPORARY ON DATABASE isolated_review FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CREATE ON DATABASE isolated_review TO bridge_control,managed_manager,managed_child;
GRANT EXECUTE ON FUNCTION pg_control_system() TO bridge_control,managed_manager,managed_child;
CREATE TABLE "Organization"(id text PRIMARY KEY,status text);
CREATE TABLE "User"(id int PRIMARY KEY,"organizationId" text,role text,"restrictedAccess" boolean,"sessionVersion" int,password text);
INSERT INTO "Organization" VALUES ('a','active'),('b','active');
INSERT INTO "User" VALUES (1,'a','admin',false,2,'hidden'),(2,'a','admin',false,2,'hidden'),(3,'b','admin',false,2,'hidden');
GRANT SELECT(id,"organizationId",role,"restrictedAccess","sessionVersion") ON "User" TO bridge_control,managed_manager,managed_child;
GRANT SELECT(id,status) ON "Organization" TO bridge_control,managed_manager,managed_child;
SQL
# Derive only on a fresh fixture, never from an unverified installation target.
grantor=$(psql -XAtc "select oid from pg_roles where rolname=current_user")
target_for(){ psql -XAt -v ON_ERROR_STOP=1 -U "$1" <<SQL
SELECT encode(sha256(convert_to(jsonb_build_array(system_identifier::text,current_database(),d.oid::text,
current_user,current_user::regrole::oid::text,'public."User"'::regclass::oid::text,
'public."Organization"'::regclass::oid::text,'auth_role','1','a','$grantor')::text,'UTF8')),'hex')
FROM pg_control_system(),pg_database d WHERE d.datname=current_database();
SQL
}
target=$(target_for bridge_control)
test ${#target} = 64
sql(){ psql -X -v ON_ERROR_STOP=1 -U bridge_control -v grantor="$grantor" -v target="$target" -v authority=auth_role -v tenant=a -v actor=1 "$@"; }
refuse(){ if sql "$@" >"$root/denied" 2>&1; then echo UNEXPECTED_SUCCESS; exit 1; fi; }
install=serving/review/install.sql
rollback=serving/review/rollback.sql
# Match the independent target for *each* candidate. A bad pin must not
# masquerade as proof that the management-chain check fired.
test "$(psql -XAtc "SELECT count(*) FROM pg_auth_members WHERE roleid='managed_child'::regrole AND member='managed_manager'::regrole AND grantor=$grantor AND admin_option AND NOT set_option AND NOT inherit_option")" = 1
for installer in managed_manager managed_child; do
  other_target=$(target_for "$installer")
  test "${#other_target}" = 64
  refuse -U "$installer" -v target="$other_target" -f "$install"
  grep -q 'CRM installer management chain refused' "$root/denied"
  test "$(sql -Atc "SELECT to_regrole('auth_role') IS NULL AND to_regnamespace('bridge') IS NULL")" = t
done
echo CRM_MANAGED_CHAIN_REFUSED_PASS
psql -X -v ON_ERROR_STOP=1 -c 'GRANT SELECT(password) ON "User" TO bridge_control'
refuse -f "$install"
grep -q 'unapproved target or installer' "$root/denied"
psql -X -v ON_ERROR_STOP=1 -c 'REVOKE SELECT(password) ON "User" FROM bridge_control'
echo CRM_INSTALLER_OVERGRANT_REFUSED_PASS
refuse -v target=wrong -f "$install"
refuse -v tenant=b -f "$install"
refuse -v actor=2 -f "$install"
refuse -U synthetic -f "$install"
sql -c 'CREATE SCHEMA bridge'
refuse -f "$install"
sql -c 'ALTER SCHEMA bridge RENAME TO preexisting'
test "$(sql -Atc "SELECT count(*) FROM pg_roles WHERE rolname='auth_role'")" = 0
sql -f "$install"
refuse -f "$install"
refuse -f serving/state.sql
echo TARGET_AND_BASELINE_PASS
for query in 'SELECT password FROM public."User"' 'SELECT id FROM public."User"' 'SELECT id FROM public."Organization"' 'UPDATE bridge."User" SET role=NULL' 'SELECT * FROM bridge.installation' 'TRUNCATE bridge.state' 'UPDATE bridge.state SET key=NULL' 'CREATE TABLE bridge.x(i int)'; do
  refuse -U auth_role -c "$query"
done
refuse -U outsider -c 'SELECT * FROM bridge.state'
refuse -U outsider -c 'SELECT * FROM bridge."User"'
test "$(sql -U auth_role -Atc 'SELECT id FROM bridge."User"')" = 1
test "$(sql -U auth_role -Atc 'SELECT id FROM bridge."Organization"')" = a
echo ISOLATION_PASS
timeout 30 node tests/managed/expiry.mjs
snapshot(){ psql -XAtc "SELECT md5(string_agg(s::text,chr(10) ORDER BY key)) FROM $1.state s"; }
before=$(snapshot bridge)
test -n "$before"
refuse -v actor=3 -f "$rollback"
# Disposable post-install drift: no private-store exception applies to CRM.
psql -X -v ON_ERROR_STOP=1 -c 'GRANT bridge_control TO managed_manager WITH ADMIN TRUE, INHERIT FALSE, SET FALSE'
refuse -f "$rollback"
grep -q 'CRM installer management chain refused' "$root/denied"
test "$before" = "$(snapshot bridge)"
test "$(sql -U auth_role -Atc 'SELECT id FROM bridge."User"')" = 1
psql -X -v ON_ERROR_STOP=1 -c 'REVOKE bridge_control FROM managed_manager'
echo CRM_ROLLBACK_CHAIN_DRIFT_REFUSED_PASS
psql -X -v ON_ERROR_STOP=1 -c 'GRANT auth_role TO outsider'
refuse -f "$rollback"
psql -X -v ON_ERROR_STOP=1 -c 'REVOKE auth_role FROM outsider'
psql -X -v ON_ERROR_STOP=1 -c 'ALTER ROLE auth_role CONNECTION LIMIT 3'
refuse -f "$rollback"
psql -X -v ON_ERROR_STOP=1 -c 'ALTER ROLE auth_role CONNECTION LIMIT 2'
sql -f "$rollback"
test "$before" = "$(snapshot bridge_retired)"
test "$(sql -Atc "SELECT count(*) FROM pg_roles WHERE rolname='auth_role'")" = 0
test "$(psql -XAtc 'SELECT count(*) FROM public."User"')" = 3
refuse -f "$install"
echo RESTORED_PASS

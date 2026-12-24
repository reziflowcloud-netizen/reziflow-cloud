\set ON_ERROR_STOP on
-- Stop the authority first. Preserve every row and quarantine the namespace.
BEGIN;
SET LOCAL search_path=pg_catalog;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='5s';
\ir target.sql
\ir edge.sql
DO $guard$
DECLARE r oid := current_setting('bridge.authority')::regrole;
BEGIN
  IF NOT EXISTS(SELECT FROM bridge.installation WHERE target=current_setting('bridge.expected'))
    OR EXISTS(SELECT FROM pg_stat_activity WHERE usesysid=r)
    OR NOT EXISTS(SELECT FROM bridge.installation WHERE authority_oid=r AND store_oid='bridge.state'::regclass)
    OR NOT EXISTS(SELECT FROM pg_namespace WHERE nspname='bridge' AND nspowner=current_user::regrole)
  THEN RAISE EXCEPTION 'rollback refused'; END IF;
END $guard$;
LOCK TABLE bridge.state IN ACCESS EXCLUSIVE MODE;
REVOKE ALL ON SCHEMA bridge FROM :"authority";
REVOKE ALL ON ALL TABLES IN SCHEMA bridge FROM :"authority";
REVOKE UPDATE(version,expires) ON bridge.state FROM :"authority";
DROP POLICY authority_state ON bridge.state;
ALTER SCHEMA bridge RENAME TO bridge_retired;
DROP ROLE :"authority";
COMMIT;

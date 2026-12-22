-- NEW EMPTY PRIVATE PROJECT ONLY; never the CRM database.
-- psql: -v expected_database_identity=<verified SHA256 from the read-only inventory>
-- No passwords, LOGIN, membership delegation, active organizations or OAuth grants.
-- Roles are inert until a separately reviewed credential/LOGIN operation.
BEGIN;
SET LOCAL statement_timeout='10000ms';
SET LOCAL lock_timeout='500ms';
SELECT set_config('legalhub.private_bootstrap_identity', :'expected_database_identity', true);
DO $guard$
DECLARE observed text;
BEGIN
  SELECT encode(sha256(convert_to(s.system_identifier::text||':'||d.oid::text,'UTF8')),'hex')
    INTO observed FROM pg_control_system() s CROSS JOIN pg_database d WHERE d.datname=current_database();
  IF current_database()<>'postgres' OR observed<>current_setting('legalhub.private_bootstrap_identity')
     OR to_regnamespace('analytics_private') IS NOT NULL OR to_regnamespace('mcp_private') IS NOT NULL
     OR EXISTS(SELECT 1 FROM pg_tables WHERE schemaname='public')
     OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN('legalhub_mcp_runtime','legalhub_analytics_publisher'))
  THEN RAISE EXCEPTION 'PRIVATE_EMPTY_TARGET_OR_IDENTITY_REQUIRED'; END IF;
END $guard$;
CREATE ROLE legalhub_mcp_runtime NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 2;
CREATE ROLE legalhub_analytics_publisher NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 1;
ALTER ROLE legalhub_mcp_runtime SET statement_timeout='3s';
ALTER ROLE legalhub_mcp_runtime SET lock_timeout='500ms';
ALTER ROLE legalhub_mcp_runtime SET idle_in_transaction_session_timeout='5s';
ALTER ROLE legalhub_analytics_publisher SET statement_timeout='3s';
ALTER ROLE legalhub_analytics_publisher SET lock_timeout='500ms';
ALTER ROLE legalhub_analytics_publisher SET idle_in_transaction_session_timeout='5s';
GRANT CONNECT ON DATABASE postgres TO legalhub_mcp_runtime,legalhub_analytics_publisher;
\set runtime_role legalhub_mcp_runtime
\set publisher_role legalhub_analytics_publisher
\ir mcp-private-store.sql
COMMIT;

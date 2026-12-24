-- Minimal empty contract schema for the networkless CI container only.
\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_user<>'synthetic' OR current_database()<>'analytics_qa' OR inet_server_addr() IS NOT NULL
   OR EXISTS(SELECT FROM pg_tables WHERE schemaname='public')
 THEN RAISE EXCEPTION 'EMPTY_SOCKET_FIXTURE_REQUIRED'; END IF;
END $$;
\set auth_role fixture_auth
\set reader_role fixture_reader
\set expected_database analytics_qa
\set auth_connection_limit 1
\set reader_connection_limit 2
\set pilot_actor_id 41
\set pilot_organization_id artificial
SELECT encode(sha256(convert_to(s.system_identifier::text||'|'||d.oid::text||'|'||d.datname,'UTF8')),'hex') AS expected_crm_target_sha256
FROM pg_control_system() s CROSS JOIN pg_database d WHERE d.datname=current_database() \gset
CREATE ROLE fixture_auth NOLOGIN NOINHERIT CONNECTION LIMIT 1;
CREATE ROLE fixture_reader NOLOGIN NOINHERIT CONNECTION LIMIT 2;
CREATE TABLE _prisma_migrations AS SELECT i AS id,now() AS finished_at,NULL::timestamp AS rolled_back_at FROM generate_series(1,55) i;
CREATE TABLE "User"(id int,password text,email text,name text,role text,"restrictedAccess" boolean,"avatarUrl" text,"organizationId" text,"sessionVersion" int);
CREATE TABLE "Organization"(id text,name text,status text,plan text,"billingStatus" text,"trialEndsAt" timestamp,"currentPeriodEndsAt" timestamp);
CREATE TABLE "Lead"(id int,"organizationId" text,"createdAt" timestamp,source text,status text,"convertedClientId" int,"convertedAt" timestamp);
CREATE TABLE "Client"(id int,"organizationId" text,"createdAt" timestamp);
CREATE TABLE "Case"(id int,"organizationId" text,"createdAt" timestamp,status text,"documentsReady" boolean,"clientId" int,"serviceId" int);
CREATE TABLE "Task"(id int,"organizationId" text,"createdAt" timestamp,status text,"dueDate" timestamp);
CREATE TABLE "Service"(id int,"organizationId" text);
SELECT format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tablename) FROM pg_tables WHERE schemaname='public' \gexec
\i /tmp/pilot/setup.sql
\i /tmp/pilot/rollback.sql
\i /tmp/pilot/setup.sql
\i /tmp/pilot/auth-rollback.sql
\i /tmp/pilot/auth-setup.sql
SELECT format('DROP POLICY %I ON public.%I',policyname,tablename) FROM pg_policies WHERE policyname LIKE 'legalhub_crm_pilot_reader_%' \gexec
SELECT format('CREATE POLICY legalhub_reader_v1 ON public.%I FOR SELECT TO PUBLIC USING(CURRENT_USER=%L)',tablename,'fixture_reader') FROM pg_tables WHERE schemaname='public' AND tablename<>'_prisma_migrations' \gexec
\i /tmp/pilot/reader-scope-upgrade.sql
\i /tmp/pilot/reader-scope-stop.sql
DO $$ BEGIN
 IF (SELECT count(*) FROM pg_policies WHERE policyname='legalhub_crm_pilot_reader_fence_v2')<>7
 OR EXISTS(SELECT FROM pg_roles WHERE rolname IN ('fixture_auth','fixture_reader') AND rolcanlogin)
 THEN RAISE EXCEPTION 'SAFE_STOP_REFUSED'; END IF;
END $$;
\echo RETAINED_PROCEDURES_PASS

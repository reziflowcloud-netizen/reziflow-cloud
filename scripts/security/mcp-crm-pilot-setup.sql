-- REVIEW-ONLY, separately approved dedicated CRM principal procedure.
-- Never a migration, startup hook or authority to run live SQL. No credentials.
-- Existing CRM data, history, global RLS, PUBLIC rights and all other roles stay intact.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL statement_timeout='5000ms';
SET LOCAL lock_timeout='500ms';
SELECT set_config('legalhub.pilot.expected_database', :'expected_database', true);
SELECT set_config('legalhub.pilot.expected_target', :'expected_crm_target_sha256', true);
SELECT set_config('legalhub.pilot.auth_role', :'auth_role', true);
SELECT set_config('legalhub.pilot.auth_limit', :'auth_connection_limit', true);
SELECT set_config('legalhub.pilot.reader_role', :'reader_role', true);
SELECT set_config('legalhub.pilot.reader_limit', :'reader_connection_limit', true);
DO $guard$
DECLARE
 expected_role text;
 role_limit integer;
 principal record;
 physical text;
 current_kind text;
BEGIN
 IF current_database()<>current_setting('legalhub.pilot.expected_database') THEN RAISE EXCEPTION 'CRM_PILOT_TARGET_REFUSED'; END IF;
 SELECT encode(sha256(convert_to(s.system_identifier::text||'|'||d.oid::text||'|'||d.datname,'UTF8')),'hex') INTO physical
 FROM pg_catalog.pg_control_system() s CROSS JOIN pg_catalog.pg_database d WHERE d.datname=current_database();
 IF physical IS DISTINCT FROM current_setting('legalhub.pilot.expected_target') THEN RAISE EXCEPTION 'CRM_PILOT_TARGET_REFUSED'; END IF;
 IF (SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)<>55 THEN RAISE EXCEPTION 'CRM_PILOT_SCHEMA_REFUSED'; END IF;
 IF current_setting('legalhub.pilot.auth_role')=current_setting('legalhub.pilot.reader_role') THEN RAISE EXCEPTION 'CRM_PILOT_ROLE_REFUSED'; END IF;
 FOREACH current_kind IN ARRAY ARRAY['auth','reader'] LOOP
  expected_role=current_setting('legalhub.pilot.'||current_kind||'_role');
  role_limit=current_setting('legalhub.pilot.'||current_kind||'_limit')::integer;
  IF expected_role!~'^[A-Za-z_][A-Za-z0-9_]{0,62}$' OR role_limit<1 OR role_limit>32 THEN RAISE EXCEPTION 'CRM_PILOT_ROLE_REFUSED'; END IF;
  SELECT * INTO principal FROM pg_roles WHERE rolname=expected_role;
  IF NOT FOUND OR principal.rolsuper OR principal.rolcreatedb OR principal.rolcreaterole OR principal.rolreplication OR principal.rolbypassrls OR principal.rolinherit
   OR principal.rolcanlogin
   OR principal.rolconnlimit<>role_limit OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=principal.oid OR roleid=principal.oid)
   OR EXISTS(SELECT 1 FROM pg_database WHERE datdba=principal.oid)
   OR EXISTS(SELECT 1 FROM pg_namespace WHERE nspowner=principal.oid)
   OR EXISTS(SELECT 1 FROM pg_class WHERE relowner=principal.oid)
   OR EXISTS(SELECT 1 FROM pg_proc WHERE proowner=principal.oid)
  THEN RAISE EXCEPTION 'CRM_PILOT_ROLE_REFUSED'; END IF;
  IF has_database_privilege(expected_role,current_database(),'CREATE') OR EXISTS(SELECT 1 FROM pg_namespace WHERE nspname NOT LIKE 'pg_temp_%' AND has_schema_privilege(expected_role,oid,'CREATE')) THEN RAISE EXCEPTION 'CRM_PILOT_DDL_REFUSED'; END IF;
  IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%'
    AND ((c.relkind IN('r','p','v','m','f') AND (has_any_column_privilege(expected_role,c.oid,'SELECT,INSERT,UPDATE') OR has_table_privilege(expected_role,c.oid,'DELETE,TRUNCATE')))
      OR CASE WHEN c.relkind='S' THEN has_sequence_privilege(expected_role,c.oid,'USAGE,SELECT,UPDATE') ELSE false END))
  THEN RAISE EXCEPTION 'CRM_PILOT_PREEXISTING_RIGHTS_REFUSED'; END IF;
  IF EXISTS(SELECT 1 FROM pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) a WHERE n.nspname='public' AND a.grantee=principal.oid)
    OR EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a WHERE p.oid='pg_catalog.pg_control_system()'::regprocedure AND a.grantee=principal.oid)
  THEN RAISE EXCEPTION 'CRM_PILOT_PREEXISTING_METADATA_RIGHTS_REFUSED'; END IF;
 END LOOP;
END $guard$;
GRANT USAGE ON SCHEMA public TO :"auth_role";
GRANT EXECUTE ON FUNCTION pg_catalog.pg_control_system() TO :"auth_role";
GRANT SELECT ("id","password","email","name","role","restrictedAccess","avatarUrl","organizationId","sessionVersion") ON public."User" TO :"auth_role";
CREATE POLICY legalhub_crm_pilot_auth_v1 ON public."User" FOR SELECT TO :"auth_role" USING (CURRENT_USER = :'auth_role');
GRANT SELECT ("id","name","status","plan","billingStatus","trialEndsAt","currentPeriodEndsAt") ON public."Organization" TO :"auth_role";
CREATE POLICY legalhub_crm_pilot_auth_v1 ON public."Organization" FOR SELECT TO :"auth_role" USING (CURRENT_USER = :'auth_role');
GRANT USAGE ON SCHEMA public TO :"reader_role";
GRANT EXECUTE ON FUNCTION pg_catalog.pg_control_system() TO :"reader_role";
GRANT SELECT ("id","status") ON public."Organization" TO :"reader_role";
CREATE POLICY legalhub_crm_pilot_reader_v1 ON public."Organization" FOR SELECT TO :"reader_role" USING (CURRENT_USER = :'reader_role');
GRANT SELECT ("id","organizationId","role","restrictedAccess","sessionVersion") ON public."User" TO :"reader_role";
CREATE POLICY legalhub_crm_pilot_reader_v1 ON public."User" FOR SELECT TO :"reader_role" USING (CURRENT_USER = :'reader_role');
GRANT SELECT ("id","organizationId","createdAt","source","status","convertedClientId","convertedAt") ON public."Lead" TO :"reader_role";
CREATE POLICY legalhub_crm_pilot_reader_v1 ON public."Lead" FOR SELECT TO :"reader_role" USING (CURRENT_USER = :'reader_role');
GRANT SELECT ("id","organizationId","createdAt") ON public."Client" TO :"reader_role";
CREATE POLICY legalhub_crm_pilot_reader_v1 ON public."Client" FOR SELECT TO :"reader_role" USING (CURRENT_USER = :'reader_role');
GRANT SELECT ("id","organizationId","createdAt","status","documentsReady","clientId","serviceId") ON public."Case" TO :"reader_role";
CREATE POLICY legalhub_crm_pilot_reader_v1 ON public."Case" FOR SELECT TO :"reader_role" USING (CURRENT_USER = :'reader_role');
GRANT SELECT ("id","organizationId") ON public."Service" TO :"reader_role";
CREATE POLICY legalhub_crm_pilot_reader_v1 ON public."Service" FOR SELECT TO :"reader_role" USING (CURRENT_USER = :'reader_role');
GRANT SELECT ("id","organizationId","createdAt","status","dueDate") ON public."Task" TO :"reader_role";
CREATE POLICY legalhub_crm_pilot_reader_v1 ON public."Task" FOR SELECT TO :"reader_role" USING (CURRENT_USER = :'reader_role');
-- Principals deliberately remain NOLOGIN. Activation is a separate reviewed step.
COMMIT;

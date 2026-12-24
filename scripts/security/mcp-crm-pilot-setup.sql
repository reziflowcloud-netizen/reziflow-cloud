-- REVIEW-ONLY owner procedure. Never a migration, startup hook or live authority.
-- Static row literals bind this delta to one tenant/named actor. No client GUC.
-- Require existing RLS; no global RLS/PUBLIC/ordinary CRM changes or credentials.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL statement_timeout='5000ms';
SET LOCAL lock_timeout='500ms';
SELECT set_config('legalhub.pilot.expected_database', :'expected_database', true);
SELECT set_config('legalhub.pilot.expected_target', :'expected_crm_target_sha256', true);
SELECT set_config('legalhub.pilot.organization', :'pilot_organization_id', true);
SELECT set_config('legalhub.pilot.actor', :'pilot_actor_id', true);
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

DO $scope$
DECLARE kind text; tab text; role_name text; role_oid oid; table_oid oid; policy_row record;
BEGIN
 IF length(current_setting('legalhub.pilot.organization')) NOT BETWEEN 1 AND 128
  OR current_setting('legalhub.pilot.actor')!~'^[1-9][0-9]{0,9}$'
  OR current_setting('legalhub.pilot.actor')::bigint>2147483647 THEN RAISE EXCEPTION 'CRM_PILOT_SCOPE_INPUT_REFUSED'; END IF;
 FOREACH kind IN ARRAY ARRAY['auth','reader'] LOOP
  role_name=current_setting('legalhub.pilot.'||kind||'_role'); SELECT oid INTO role_oid FROM pg_roles WHERE rolname=role_name;
  IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%' AND ((c.relkind IN('r','p','v','m','f') AND (has_any_column_privilege(role_name,c.oid,'INSERT,UPDATE') OR has_table_privilege(role_name,c.oid,'DELETE,TRUNCATE'))) OR CASE WHEN c.relkind='S' THEN has_sequence_privilege(role_name,c.oid,'USAGE,SELECT,UPDATE') ELSE false END)) THEN RAISE EXCEPTION 'CRM_PILOT_WRITE_RIGHTS_DRIFT'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.prosecdef AND n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_temp_%' AND has_function_privilege(role_oid,p.oid,'EXECUTE')) THEN RAISE EXCEPTION 'CRM_PILOT_CALLABLE_DEFINER_REFUSED'; END IF;
  FOREACH tab IN ARRAY CASE WHEN kind='auth' THEN ARRAY['User','Organization'] ELSE ARRAY['Organization','User','Lead','Client','Case','Service','Task'] END LOOP
   table_oid=to_regclass(format('public.%I',tab));
   IF table_oid IS NULL OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=table_oid AND relkind='r' AND relrowsecurity AND relowner<>role_oid) THEN RAISE EXCEPTION 'CRM_PILOT_RLS_REFUSED'; END IF;
   IF EXISTS(SELECT 1 FROM pg_policy p WHERE p.polrelid=table_oid AND (0=ANY(p.polroles) OR role_oid=ANY(p.polroles))) THEN RAISE EXCEPTION 'CRM_PILOT_EXISTING_POLICY_REFUSED'; END IF;
  END LOOP;
 END LOOP;
END $scope$;
GRANT USAGE ON SCHEMA public TO :"auth_role";
GRANT EXECUTE ON FUNCTION pg_catalog.pg_control_system() TO :"auth_role";
GRANT SELECT ("id","password","email","name","role","restrictedAccess","avatarUrl","organizationId","sessionVersion") ON public."User" TO :"auth_role";
GRANT SELECT ("id","name","status","plan","billingStatus","trialEndsAt","currentPeriodEndsAt") ON public."Organization" TO :"auth_role";
CREATE POLICY legalhub_crm_pilot_auth_allow_v2 ON public."User" AS PERMISSIVE FOR SELECT TO :"auth_role" USING ((CURRENT_USER = :'auth_role'::name) AND ("organizationId" = :'pilot_organization_id'::text) AND (id = :'pilot_actor_id'::integer));
CREATE POLICY legalhub_crm_pilot_auth_fence_v2 ON public."User" AS RESTRICTIVE FOR SELECT TO :"auth_role" USING ((CURRENT_USER = :'auth_role'::name) AND ("organizationId" = :'pilot_organization_id'::text) AND (id = :'pilot_actor_id'::integer));
CREATE POLICY legalhub_crm_pilot_auth_allow_v2 ON public."Organization" AS PERMISSIVE FOR SELECT TO :"auth_role" USING ((CURRENT_USER = :'auth_role'::name) AND (id = :'pilot_organization_id'::text));
CREATE POLICY legalhub_crm_pilot_auth_fence_v2 ON public."Organization" AS RESTRICTIVE FOR SELECT TO :"auth_role" USING ((CURRENT_USER = :'auth_role'::name) AND (id = :'pilot_organization_id'::text));
GRANT USAGE ON SCHEMA public TO :"reader_role";
GRANT EXECUTE ON FUNCTION pg_catalog.pg_control_system() TO :"reader_role";
GRANT SELECT ("id","status") ON public."Organization" TO :"reader_role";
GRANT SELECT ("id","organizationId","role","restrictedAccess","sessionVersion") ON public."User" TO :"reader_role";
GRANT SELECT ("id","organizationId","createdAt","source","status","convertedClientId","convertedAt") ON public."Lead" TO :"reader_role";
GRANT SELECT ("id","organizationId","createdAt") ON public."Client" TO :"reader_role";
GRANT SELECT ("id","organizationId","createdAt","status","documentsReady","clientId","serviceId") ON public."Case" TO :"reader_role";
GRANT SELECT ("id","organizationId") ON public."Service" TO :"reader_role";
GRANT SELECT ("id","organizationId","createdAt","status","dueDate") ON public."Task" TO :"reader_role";
CREATE POLICY legalhub_crm_pilot_reader_allow_v2 ON public."Organization" AS PERMISSIVE FOR SELECT TO :"reader_role" USING ((CURRENT_USER = :'reader_role'::name) AND (id = :'pilot_organization_id'::text));
CREATE POLICY legalhub_crm_pilot_reader_fence_v2 ON public."Organization" AS RESTRICTIVE FOR SELECT TO :"reader_role" USING ((CURRENT_USER = :'reader_role'::name) AND (id = :'pilot_organization_id'::text));
CREATE POLICY legalhub_crm_pilot_reader_allow_v2 ON public."User" AS PERMISSIVE FOR SELECT TO :"reader_role" USING ((CURRENT_USER = :'reader_role'::name) AND ("organizationId" = :'pilot_organization_id'::text));
CREATE POLICY legalhub_crm_pilot_reader_fence_v2 ON public."User" AS RESTRICTIVE FOR SELECT TO :"reader_role" USING ((CURRENT_USER = :'reader_role'::name) AND ("organizationId" = :'pilot_organization_id'::text));
CREATE POLICY legalhub_crm_pilot_reader_allow_v2 ON public."Lead" AS PERMISSIVE FOR SELECT TO :"reader_role" USING ((CURRENT_USER = :'reader_role'::name) AND ("organizationId" = :'pilot_organization_id'::text));
CREATE POLICY legalhub_crm_pilot_reader_fence_v2 ON public."Lead" AS RESTRICTIVE FOR SELECT TO :"reader_role" USING ((CURRENT_USER = :'reader_role'::name) AND ("organizationId" = :'pilot_organization_id'::text));
CREATE POLICY legalhub_crm_pilot_reader_allow_v2 ON public."Client" AS PERMISSIVE FOR SELECT TO :"reader_role" USING ((CURRENT_USER = :'reader_role'::name) AND ("organizationId" = :'pilot_organization_id'::text));
CREATE POLICY legalhub_crm_pilot_reader_fence_v2 ON public."Client" AS RESTRICTIVE FOR SELECT TO :"reader_role" USING ((CURRENT_USER = :'reader_role'::name) AND ("organizationId" = :'pilot_organization_id'::text));
CREATE POLICY legalhub_crm_pilot_reader_allow_v2 ON public."Case" AS PERMISSIVE FOR SELECT TO :"reader_role" USING ((CURRENT_USER = :'reader_role'::name) AND ("organizationId" = :'pilot_organization_id'::text));
CREATE POLICY legalhub_crm_pilot_reader_fence_v2 ON public."Case" AS RESTRICTIVE FOR SELECT TO :"reader_role" USING ((CURRENT_USER = :'reader_role'::name) AND ("organizationId" = :'pilot_organization_id'::text));
CREATE POLICY legalhub_crm_pilot_reader_allow_v2 ON public."Service" AS PERMISSIVE FOR SELECT TO :"reader_role" USING ((CURRENT_USER = :'reader_role'::name) AND ("organizationId" = :'pilot_organization_id'::text));
CREATE POLICY legalhub_crm_pilot_reader_fence_v2 ON public."Service" AS RESTRICTIVE FOR SELECT TO :"reader_role" USING ((CURRENT_USER = :'reader_role'::name) AND ("organizationId" = :'pilot_organization_id'::text));
CREATE POLICY legalhub_crm_pilot_reader_allow_v2 ON public."Task" AS PERMISSIVE FOR SELECT TO :"reader_role" USING ((CURRENT_USER = :'reader_role'::name) AND ("organizationId" = :'pilot_organization_id'::text));
CREATE POLICY legalhub_crm_pilot_reader_fence_v2 ON public."Task" AS RESTRICTIVE FOR SELECT TO :"reader_role" USING ((CURRENT_USER = :'reader_role'::name) AND ("organizationId" = :'pilot_organization_id'::text));
DO $owned_delta$
DECLARE kind text; tab text; role_name text; role_oid oid; table_oid oid; expected_expr text; policy_row record; mode text; expected_name text;
BEGIN
 IF length(current_setting('legalhub.pilot.organization')) NOT BETWEEN 1 AND 128 OR current_setting('legalhub.pilot.actor')!~'^[1-9][0-9]{0,9}$' OR current_setting('legalhub.pilot.actor')::bigint>2147483647 THEN RAISE EXCEPTION 'CRM_PILOT_SCOPE_INPUT_REFUSED'; END IF;
kind='auth'; role_name=current_setting('legalhub.pilot.'||kind||'_role'); SELECT oid INTO role_oid FROM pg_roles WHERE rolname=role_name;
IF EXISTS((SELECT n.nspname::text,c.relname::text,a.attname::text FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE a.attnum>0 AND NOT a.attisdropped AND c.relkind IN('r','p','v','m','f') AND n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%' AND has_column_privilege(role_name,c.oid,a.attnum,'SELECT')) EXCEPT (VALUES ('public','User','id'),('public','User','password'),('public','User','email'),('public','User','name'),('public','User','role'),('public','User','restrictedAccess'),('public','User','avatarUrl'),('public','User','organizationId'),('public','User','sessionVersion'),('public','Organization','id'),('public','Organization','name'),('public','Organization','status'),('public','Organization','plan'),('public','Organization','billingStatus'),('public','Organization','trialEndsAt'),('public','Organization','currentPeriodEndsAt'))) OR EXISTS((VALUES ('public','User','id'),('public','User','password'),('public','User','email'),('public','User','name'),('public','User','role'),('public','User','restrictedAccess'),('public','User','avatarUrl'),('public','User','organizationId'),('public','User','sessionVersion'),('public','Organization','id'),('public','Organization','name'),('public','Organization','status'),('public','Organization','plan'),('public','Organization','billingStatus'),('public','Organization','trialEndsAt'),('public','Organization','currentPeriodEndsAt')) EXCEPT (SELECT n.nspname::text,c.relname::text,a.attname::text FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE a.attnum>0 AND NOT a.attisdropped AND c.relkind IN('r','p','v','m','f') AND n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%' AND has_column_privilege(role_name,c.oid,a.attnum,'SELECT'))) THEN RAISE EXCEPTION 'CRM_PILOT_RIGHTS_DRIFT'; END IF;
IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%' AND ((c.relkind IN('r','p','v','m','f') AND (has_any_column_privilege(role_name,c.oid,'INSERT,UPDATE') OR has_table_privilege(role_name,c.oid,'DELETE,TRUNCATE'))) OR CASE WHEN c.relkind='S' THEN has_sequence_privilege(role_name,c.oid,'USAGE,SELECT,UPDATE') ELSE false END)) THEN RAISE EXCEPTION 'CRM_PILOT_WRITE_RIGHTS_DRIFT'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.prosecdef AND n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_temp_%' AND has_function_privilege(role_oid,p.oid,'EXECUTE')) THEN RAISE EXCEPTION 'CRM_PILOT_CALLABLE_DEFINER_REFUSED'; END IF;
FOREACH tab IN ARRAY ARRAY['User','Organization'] LOOP
 table_oid=to_regclass(format('public.%I',tab));
IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=table_oid AND relkind='r' AND relrowsecurity AND relowner<>role_oid) THEN RAISE EXCEPTION 'CRM_PILOT_RLS_REFUSED'; END IF;
IF (SELECT count(*) FROM pg_policy p WHERE p.polrelid=table_oid AND (0=ANY(p.polroles) OR role_oid=ANY(p.polroles)))<>2 THEN RAISE EXCEPTION 'CRM_PILOT_POLICY_SET_DRIFT'; END IF;
expected_expr=CASE WHEN tab='Organization' THEN format('((CURRENT_USER = %L::name) AND (id = %L::text))',role_name,current_setting('legalhub.pilot.organization'))
    WHEN kind='auth' THEN format('((CURRENT_USER = %L::name) AND ("organizationId" = %L::text) AND (id = %s))',role_name,current_setting('legalhub.pilot.organization'),current_setting('legalhub.pilot.actor')::integer)
    ELSE format('((CURRENT_USER = %L::name) AND ("organizationId" = %L::text))',role_name,current_setting('legalhub.pilot.organization')) END;
 FOREACH mode IN ARRAY ARRAY['allow','fence'] LOOP
  expected_name='legalhub_crm_pilot_'||kind||'_'||mode||'_v2';
  SELECT * INTO policy_row FROM pg_policy WHERE polrelid=table_oid AND polname=expected_name;
  IF NOT FOUND OR policy_row.polcmd<>'r' OR policy_row.polroles<>ARRAY[role_oid] OR policy_row.polpermissive<>(mode='allow') OR policy_row.polwithcheck IS NOT NULL OR pg_get_expr(policy_row.polqual,policy_row.polrelid)<>expected_expr THEN RAISE EXCEPTION 'CRM_PILOT_POLICY_DRIFT'; END IF;
 END LOOP;
END LOOP;
kind='reader'; role_name=current_setting('legalhub.pilot.'||kind||'_role'); SELECT oid INTO role_oid FROM pg_roles WHERE rolname=role_name;
IF EXISTS((SELECT n.nspname::text,c.relname::text,a.attname::text FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE a.attnum>0 AND NOT a.attisdropped AND c.relkind IN('r','p','v','m','f') AND n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%' AND has_column_privilege(role_name,c.oid,a.attnum,'SELECT')) EXCEPT (VALUES ('public','Organization','id'),('public','Organization','status'),('public','User','id'),('public','User','organizationId'),('public','User','role'),('public','User','restrictedAccess'),('public','User','sessionVersion'),('public','Lead','id'),('public','Lead','organizationId'),('public','Lead','createdAt'),('public','Lead','source'),('public','Lead','status'),('public','Lead','convertedClientId'),('public','Lead','convertedAt'),('public','Client','id'),('public','Client','organizationId'),('public','Client','createdAt'),('public','Case','id'),('public','Case','organizationId'),('public','Case','createdAt'),('public','Case','status'),('public','Case','documentsReady'),('public','Case','clientId'),('public','Case','serviceId'),('public','Service','id'),('public','Service','organizationId'),('public','Task','id'),('public','Task','organizationId'),('public','Task','createdAt'),('public','Task','status'),('public','Task','dueDate'))) OR EXISTS((VALUES ('public','Organization','id'),('public','Organization','status'),('public','User','id'),('public','User','organizationId'),('public','User','role'),('public','User','restrictedAccess'),('public','User','sessionVersion'),('public','Lead','id'),('public','Lead','organizationId'),('public','Lead','createdAt'),('public','Lead','source'),('public','Lead','status'),('public','Lead','convertedClientId'),('public','Lead','convertedAt'),('public','Client','id'),('public','Client','organizationId'),('public','Client','createdAt'),('public','Case','id'),('public','Case','organizationId'),('public','Case','createdAt'),('public','Case','status'),('public','Case','documentsReady'),('public','Case','clientId'),('public','Case','serviceId'),('public','Service','id'),('public','Service','organizationId'),('public','Task','id'),('public','Task','organizationId'),('public','Task','createdAt'),('public','Task','status'),('public','Task','dueDate')) EXCEPT (SELECT n.nspname::text,c.relname::text,a.attname::text FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE a.attnum>0 AND NOT a.attisdropped AND c.relkind IN('r','p','v','m','f') AND n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%' AND has_column_privilege(role_name,c.oid,a.attnum,'SELECT'))) THEN RAISE EXCEPTION 'CRM_PILOT_RIGHTS_DRIFT'; END IF;
IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%' AND ((c.relkind IN('r','p','v','m','f') AND (has_any_column_privilege(role_name,c.oid,'INSERT,UPDATE') OR has_table_privilege(role_name,c.oid,'DELETE,TRUNCATE'))) OR CASE WHEN c.relkind='S' THEN has_sequence_privilege(role_name,c.oid,'USAGE,SELECT,UPDATE') ELSE false END)) THEN RAISE EXCEPTION 'CRM_PILOT_WRITE_RIGHTS_DRIFT'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE p.prosecdef AND n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_temp_%' AND has_function_privilege(role_oid,p.oid,'EXECUTE')) THEN RAISE EXCEPTION 'CRM_PILOT_CALLABLE_DEFINER_REFUSED'; END IF;
FOREACH tab IN ARRAY ARRAY['Organization','User','Lead','Client','Case','Service','Task'] LOOP
 table_oid=to_regclass(format('public.%I',tab));
IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=table_oid AND relkind='r' AND relrowsecurity AND relowner<>role_oid) THEN RAISE EXCEPTION 'CRM_PILOT_RLS_REFUSED'; END IF;
IF (SELECT count(*) FROM pg_policy p WHERE p.polrelid=table_oid AND (0=ANY(p.polroles) OR role_oid=ANY(p.polroles)))<>2 THEN RAISE EXCEPTION 'CRM_PILOT_POLICY_SET_DRIFT'; END IF;
expected_expr=CASE WHEN tab='Organization' THEN format('((CURRENT_USER = %L::name) AND (id = %L::text))',role_name,current_setting('legalhub.pilot.organization'))
    WHEN kind='auth' THEN format('((CURRENT_USER = %L::name) AND ("organizationId" = %L::text) AND (id = %s))',role_name,current_setting('legalhub.pilot.organization'),current_setting('legalhub.pilot.actor')::integer)
    ELSE format('((CURRENT_USER = %L::name) AND ("organizationId" = %L::text))',role_name,current_setting('legalhub.pilot.organization')) END;
 FOREACH mode IN ARRAY ARRAY['allow','fence'] LOOP
  expected_name='legalhub_crm_pilot_'||kind||'_'||mode||'_v2';
  SELECT * INTO policy_row FROM pg_policy WHERE polrelid=table_oid AND polname=expected_name;
  IF NOT FOUND OR policy_row.polcmd<>'r' OR policy_row.polroles<>ARRAY[role_oid] OR policy_row.polpermissive<>(mode='allow') OR policy_row.polwithcheck IS NOT NULL OR pg_get_expr(policy_row.polqual,policy_row.polrelid)<>expected_expr THEN RAISE EXCEPTION 'CRM_PILOT_POLICY_DRIFT'; END IF;
 END LOOP;
END LOOP;
END $owned_delta$;
-- Principals deliberately remain NOLOGIN. No client can alter literal scope.
COMMIT;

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
   OR principal.rolconnlimit<>role_limit OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=principal.oid OR roleid=principal.oid)
   OR EXISTS(SELECT 1 FROM pg_database WHERE datdba=principal.oid)
   OR EXISTS(SELECT 1 FROM pg_namespace WHERE nspowner=principal.oid)
   OR EXISTS(SELECT 1 FROM pg_class WHERE relowner=principal.oid)
   OR EXISTS(SELECT 1 FROM pg_proc WHERE proowner=principal.oid)
  THEN RAISE EXCEPTION 'CRM_PILOT_ROLE_REFUSED'; END IF;
  IF has_database_privilege(expected_role,current_database(),'CREATE') OR EXISTS(SELECT 1 FROM pg_namespace WHERE nspname NOT LIKE 'pg_temp_%' AND has_schema_privilege(expected_role,oid,'CREATE')) THEN RAISE EXCEPTION 'CRM_PILOT_DDL_REFUSED'; END IF;
 END LOOP;
END $guard$;
DO $owned_delta$
DECLARE expected_role text; principal_oid oid; policy_row record; BEGIN
 expected_role=current_setting('legalhub.pilot.auth_role');
 SELECT oid INTO principal_oid FROM pg_roles WHERE rolname=expected_role;
 IF EXISTS((SELECT n.nspname::text,c.relname::text,a.attname::text FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE a.attnum>0 AND NOT a.attisdropped AND c.relkind IN('r','p','v','m','f') AND n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%' AND has_column_privilege(expected_role,c.oid,a.attnum,'SELECT')) EXCEPT (VALUES ('public','User','id'),('public','User','password'),('public','User','email'),('public','User','name'),('public','User','role'),('public','User','restrictedAccess'),('public','User','avatarUrl'),('public','User','organizationId'),('public','User','sessionVersion'),('public','Organization','id'),('public','Organization','name'),('public','Organization','status'),('public','Organization','plan'),('public','Organization','billingStatus'),('public','Organization','trialEndsAt'),('public','Organization','currentPeriodEndsAt'))) OR EXISTS((VALUES ('public','User','id'),('public','User','password'),('public','User','email'),('public','User','name'),('public','User','role'),('public','User','restrictedAccess'),('public','User','avatarUrl'),('public','User','organizationId'),('public','User','sessionVersion'),('public','Organization','id'),('public','Organization','name'),('public','Organization','status'),('public','Organization','plan'),('public','Organization','billingStatus'),('public','Organization','trialEndsAt'),('public','Organization','currentPeriodEndsAt')) EXCEPT (SELECT n.nspname::text,c.relname::text,a.attname::text FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE a.attnum>0 AND NOT a.attisdropped AND c.relkind IN('r','p','v','m','f') AND n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%' AND has_column_privilege(expected_role,c.oid,a.attnum,'SELECT'))) THEN RAISE EXCEPTION 'CRM_PILOT_ROLLBACK_RIGHTS_DRIFT'; END IF;
 SELECT * INTO policy_row FROM pg_policy WHERE polrelid='public."User"'::regclass AND polname='legalhub_crm_pilot_auth_v1';
 IF NOT FOUND OR policy_row.polcmd<>'r' OR policy_row.polroles<>ARRAY[principal_oid] OR NOT policy_row.polpermissive OR pg_get_expr(policy_row.polqual,policy_row.polrelid)<>format('(CURRENT_USER = %L::name)',expected_role) THEN RAISE EXCEPTION 'CRM_PILOT_ROLLBACK_POLICY_DRIFT'; END IF;
 SELECT * INTO policy_row FROM pg_policy WHERE polrelid='public."Organization"'::regclass AND polname='legalhub_crm_pilot_auth_v1';
 IF NOT FOUND OR policy_row.polcmd<>'r' OR policy_row.polroles<>ARRAY[principal_oid] OR NOT policy_row.polpermissive OR pg_get_expr(policy_row.polqual,policy_row.polrelid)<>format('(CURRENT_USER = %L::name)',expected_role) THEN RAISE EXCEPTION 'CRM_PILOT_ROLLBACK_POLICY_DRIFT'; END IF;
 expected_role=current_setting('legalhub.pilot.reader_role');
 SELECT oid INTO principal_oid FROM pg_roles WHERE rolname=expected_role;
 IF EXISTS((SELECT n.nspname::text,c.relname::text,a.attname::text FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE a.attnum>0 AND NOT a.attisdropped AND c.relkind IN('r','p','v','m','f') AND n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%' AND has_column_privilege(expected_role,c.oid,a.attnum,'SELECT')) EXCEPT (VALUES ('public','Organization','id'),('public','Organization','status'),('public','User','id'),('public','User','organizationId'),('public','User','role'),('public','User','restrictedAccess'),('public','User','sessionVersion'),('public','Lead','id'),('public','Lead','organizationId'),('public','Lead','createdAt'),('public','Lead','source'),('public','Lead','status'),('public','Lead','convertedClientId'),('public','Lead','convertedAt'),('public','Client','id'),('public','Client','organizationId'),('public','Client','createdAt'),('public','Case','id'),('public','Case','organizationId'),('public','Case','createdAt'),('public','Case','status'),('public','Case','documentsReady'),('public','Case','clientId'),('public','Case','serviceId'),('public','Service','id'),('public','Service','organizationId'),('public','Task','id'),('public','Task','organizationId'),('public','Task','createdAt'),('public','Task','status'),('public','Task','dueDate'))) OR EXISTS((VALUES ('public','Organization','id'),('public','Organization','status'),('public','User','id'),('public','User','organizationId'),('public','User','role'),('public','User','restrictedAccess'),('public','User','sessionVersion'),('public','Lead','id'),('public','Lead','organizationId'),('public','Lead','createdAt'),('public','Lead','source'),('public','Lead','status'),('public','Lead','convertedClientId'),('public','Lead','convertedAt'),('public','Client','id'),('public','Client','organizationId'),('public','Client','createdAt'),('public','Case','id'),('public','Case','organizationId'),('public','Case','createdAt'),('public','Case','status'),('public','Case','documentsReady'),('public','Case','clientId'),('public','Case','serviceId'),('public','Service','id'),('public','Service','organizationId'),('public','Task','id'),('public','Task','organizationId'),('public','Task','createdAt'),('public','Task','status'),('public','Task','dueDate')) EXCEPT (SELECT n.nspname::text,c.relname::text,a.attname::text FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE a.attnum>0 AND NOT a.attisdropped AND c.relkind IN('r','p','v','m','f') AND n.nspname NOT IN('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%' AND has_column_privilege(expected_role,c.oid,a.attnum,'SELECT'))) THEN RAISE EXCEPTION 'CRM_PILOT_ROLLBACK_RIGHTS_DRIFT'; END IF;
 SELECT * INTO policy_row FROM pg_policy WHERE polrelid='public."Organization"'::regclass AND polname='legalhub_crm_pilot_reader_v1';
 IF NOT FOUND OR policy_row.polcmd<>'r' OR policy_row.polroles<>ARRAY[principal_oid] OR NOT policy_row.polpermissive OR pg_get_expr(policy_row.polqual,policy_row.polrelid)<>format('(CURRENT_USER = %L::name)',expected_role) THEN RAISE EXCEPTION 'CRM_PILOT_ROLLBACK_POLICY_DRIFT'; END IF;
 SELECT * INTO policy_row FROM pg_policy WHERE polrelid='public."User"'::regclass AND polname='legalhub_crm_pilot_reader_v1';
 IF NOT FOUND OR policy_row.polcmd<>'r' OR policy_row.polroles<>ARRAY[principal_oid] OR NOT policy_row.polpermissive OR pg_get_expr(policy_row.polqual,policy_row.polrelid)<>format('(CURRENT_USER = %L::name)',expected_role) THEN RAISE EXCEPTION 'CRM_PILOT_ROLLBACK_POLICY_DRIFT'; END IF;
 SELECT * INTO policy_row FROM pg_policy WHERE polrelid='public."Lead"'::regclass AND polname='legalhub_crm_pilot_reader_v1';
 IF NOT FOUND OR policy_row.polcmd<>'r' OR policy_row.polroles<>ARRAY[principal_oid] OR NOT policy_row.polpermissive OR pg_get_expr(policy_row.polqual,policy_row.polrelid)<>format('(CURRENT_USER = %L::name)',expected_role) THEN RAISE EXCEPTION 'CRM_PILOT_ROLLBACK_POLICY_DRIFT'; END IF;
 SELECT * INTO policy_row FROM pg_policy WHERE polrelid='public."Client"'::regclass AND polname='legalhub_crm_pilot_reader_v1';
 IF NOT FOUND OR policy_row.polcmd<>'r' OR policy_row.polroles<>ARRAY[principal_oid] OR NOT policy_row.polpermissive OR pg_get_expr(policy_row.polqual,policy_row.polrelid)<>format('(CURRENT_USER = %L::name)',expected_role) THEN RAISE EXCEPTION 'CRM_PILOT_ROLLBACK_POLICY_DRIFT'; END IF;
 SELECT * INTO policy_row FROM pg_policy WHERE polrelid='public."Case"'::regclass AND polname='legalhub_crm_pilot_reader_v1';
 IF NOT FOUND OR policy_row.polcmd<>'r' OR policy_row.polroles<>ARRAY[principal_oid] OR NOT policy_row.polpermissive OR pg_get_expr(policy_row.polqual,policy_row.polrelid)<>format('(CURRENT_USER = %L::name)',expected_role) THEN RAISE EXCEPTION 'CRM_PILOT_ROLLBACK_POLICY_DRIFT'; END IF;
 SELECT * INTO policy_row FROM pg_policy WHERE polrelid='public."Service"'::regclass AND polname='legalhub_crm_pilot_reader_v1';
 IF NOT FOUND OR policy_row.polcmd<>'r' OR policy_row.polroles<>ARRAY[principal_oid] OR NOT policy_row.polpermissive OR pg_get_expr(policy_row.polqual,policy_row.polrelid)<>format('(CURRENT_USER = %L::name)',expected_role) THEN RAISE EXCEPTION 'CRM_PILOT_ROLLBACK_POLICY_DRIFT'; END IF;
 SELECT * INTO policy_row FROM pg_policy WHERE polrelid='public."Task"'::regclass AND polname='legalhub_crm_pilot_reader_v1';
 IF NOT FOUND OR policy_row.polcmd<>'r' OR policy_row.polroles<>ARRAY[principal_oid] OR NOT policy_row.polpermissive OR pg_get_expr(policy_row.polqual,policy_row.polrelid)<>format('(CURRENT_USER = %L::name)',expected_role) THEN RAISE EXCEPTION 'CRM_PILOT_ROLLBACK_POLICY_DRIFT'; END IF;
END $owned_delta$;
ALTER ROLE :"auth_role" NOLOGIN;
DROP POLICY legalhub_crm_pilot_auth_v1 ON public."User";
REVOKE SELECT ("id","password","email","name","role","restrictedAccess","avatarUrl","organizationId","sessionVersion") ON public."User" FROM :"auth_role";
DROP POLICY legalhub_crm_pilot_auth_v1 ON public."Organization";
REVOKE SELECT ("id","name","status","plan","billingStatus","trialEndsAt","currentPeriodEndsAt") ON public."Organization" FROM :"auth_role";
REVOKE EXECUTE ON FUNCTION pg_catalog.pg_control_system() FROM :"auth_role";
REVOKE USAGE ON SCHEMA public FROM :"auth_role";
ALTER ROLE :"reader_role" NOLOGIN;
DROP POLICY legalhub_crm_pilot_reader_v1 ON public."Organization";
REVOKE SELECT ("id","status") ON public."Organization" FROM :"reader_role";
DROP POLICY legalhub_crm_pilot_reader_v1 ON public."User";
REVOKE SELECT ("id","organizationId","role","restrictedAccess","sessionVersion") ON public."User" FROM :"reader_role";
DROP POLICY legalhub_crm_pilot_reader_v1 ON public."Lead";
REVOKE SELECT ("id","organizationId","createdAt","source","status","convertedClientId","convertedAt") ON public."Lead" FROM :"reader_role";
DROP POLICY legalhub_crm_pilot_reader_v1 ON public."Client";
REVOKE SELECT ("id","organizationId","createdAt") ON public."Client" FROM :"reader_role";
DROP POLICY legalhub_crm_pilot_reader_v1 ON public."Case";
REVOKE SELECT ("id","organizationId","createdAt","status","documentsReady","clientId","serviceId") ON public."Case" FROM :"reader_role";
DROP POLICY legalhub_crm_pilot_reader_v1 ON public."Service";
REVOKE SELECT ("id","organizationId") ON public."Service" FROM :"reader_role";
DROP POLICY legalhub_crm_pilot_reader_v1 ON public."Task";
REVOKE SELECT ("id","organizationId","createdAt","status","dueDate") ON public."Task" FROM :"reader_role";
REVOKE EXECUTE ON FUNCTION pg_catalog.pg_control_system() FROM :"reader_role";
REVOKE USAGE ON SCHEMA public FROM :"reader_role";
-- No DROP ROLE, DROP OWNED, data/history operation, session termination or PUBLIC change.
COMMIT;

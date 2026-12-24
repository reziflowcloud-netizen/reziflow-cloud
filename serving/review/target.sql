-- Called inside the installer transaction. Review pins are supplied out of band.
SELECT set_config('bridge.expected', :'target', true) AS target,
       set_config('bridge.authority', :'authority', true) AS principal,
       set_config('bridge.actor', :'actor', true) AS subject,
       set_config('bridge.tenant', :'tenant', true) AS org,
       set_config('bridge.grantor', :'grantor', true) AS grantor \gset guard_
DO $check$
DECLARE
  observed text;
  admin pg_roles;
BEGIN
  SELECT * INTO STRICT admin FROM pg_roles WHERE rolname=current_user;
  SELECT encode(sha256(convert_to(jsonb_build_array(
    system_identifier::text,current_database(),d.oid::text,current_user,admin.oid::text,
    'public."User"'::regclass::oid::text,'public."Organization"'::regclass::oid::text,
    current_setting('bridge.authority'),current_setting('bridge.actor'),
    current_setting('bridge.tenant'),current_setting('bridge.grantor'))::text,'UTF8')),'hex')
    INTO STRICT observed FROM pg_control_system(),pg_database d WHERE d.datname=current_database();
  IF observed IS DISTINCT FROM current_setting('bridge.expected')
    OR current_setting('server_version_num')::integer<160000
    OR current_user<>session_user OR admin.rolsuper OR NOT admin.rolcreaterole
    OR admin.rolbypassrls OR NOT admin.rolcanlogin
    OR current_setting('bridge.authority') !~ '^[a-z][a-z0-9_]{2,48}$'
    OR NOT EXISTS(SELECT FROM pg_roles WHERE oid=current_setting('bridge.grantor')::oid AND rolsuper)
    OR EXISTS(SELECT FROM pg_auth_members WHERE roleid=admin.oid OR
       (member=admin.oid AND roleid IS DISTINCT FROM to_regrole(current_setting('bridge.authority'))))
    OR EXISTS(SELECT FROM pg_default_acl WHERE defaclrole=admin.oid)
  THEN RAISE EXCEPTION 'unapproved target or installer'; END IF;
END $check$;

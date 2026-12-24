DO $edge$
DECLARE
  runtime oid := current_setting('bridge.authority')::regrole;
BEGIN
  IF NOT EXISTS(SELECT FROM pg_roles WHERE oid=runtime AND rolcanlogin AND NOT rolinherit
         AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreatedb AND NOT rolcreaterole
         AND NOT rolreplication AND rolconnlimit=2)
    OR (SELECT count(*) FROM pg_auth_members WHERE member=runtime OR roleid=runtime)<>1
    OR NOT EXISTS(SELECT FROM pg_auth_members WHERE roleid=runtime AND member=current_user::regrole
      AND grantor=current_setting('bridge.grantor')::oid AND admin_option AND NOT inherit_option AND NOT set_option)
    OR EXISTS(SELECT FROM pg_stat_activity WHERE usesysid=runtime)
  THEN RAISE EXCEPTION 'role provenance or activity drift'; END IF;
END $edge$;

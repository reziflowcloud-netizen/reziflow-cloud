DO $edge$
DECLARE
  runtime oid := current_setting('bridge.authority')::regrole;
BEGIN
  IF (SELECT count(*) FROM pg_auth_members WHERE member=runtime OR roleid=runtime)<>1
    OR NOT EXISTS(SELECT FROM pg_auth_members WHERE roleid=runtime AND member=current_user::regrole
      AND grantor=current_setting('bridge.grantor')::oid AND admin_option AND NOT inherit_option AND NOT set_option)
    OR EXISTS(SELECT FROM pg_stat_activity WHERE usesysid=runtime)
  THEN RAISE EXCEPTION 'role provenance or activity drift'; END IF;
END $edge$;

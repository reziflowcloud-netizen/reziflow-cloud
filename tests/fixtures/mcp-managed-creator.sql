-- Disposable PG17/18 only. Never install this fixture or persist its synthetic roles.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL statement_timeout='5s';
SET LOCAL lock_timeout='500ms';
DO $$
BEGIN
 IF current_database()<>'analytics_qa' OR current_user<>'synthetic'
   OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 189999
   OR NOT EXISTS(SELECT FROM pg_roles WHERE oid=10 AND rolname=current_user AND rolsuper)
 THEN RAISE EXCEPTION 'SYNTHETIC_BOOTSTRAP_REQUIRED'; END IF;
END $$;
CREATE ROLE fixture_creator CREATEROLE NOSUPERUSER NOINHERIT NOLOGIN;
CREATE ROLE fixture_extra NOLOGIN;
SET LOCAL SESSION AUTHORIZATION fixture_creator;
CREATE ROLE fixture_managed NOINHERIT NOLOGIN CONNECTION LIMIT 2;
RESET SESSION AUTHORIZATION;

-- Match the pinned synthetic creator and bootstrap grantor by OID. Shape only.
CREATE FUNCTION pg_temp.match_creator(subject oid, trusted oid, provenance oid)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT count(*)=1 AND coalesce(bool_and(m.roleid=subject AND m.member=trusted
   AND m.grantor=provenance AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option
   AND NOT a.rolsuper AND a.rolcreaterole AND b.rolsuper),false)
   AND NOT pg_has_role(trusted,subject,'USAGE') AND NOT pg_has_role(trusted,subject,'SET')
 FROM pg_auth_members m JOIN pg_roles a ON a.oid=m.member JOIN pg_roles b ON b.oid=m.grantor
 WHERE m.roleid=subject OR m.member=subject
$$;
DO $$
DECLARE s oid:='fixture_managed'::regrole; a oid:='fixture_creator'::regrole; x oid:='fixture_extra'::regrole;
BEGIN
 IF pg_temp.match_creator(s,a,10) IS NOT TRUE OR pg_temp.match_creator(s,x,10) IS NOT FALSE
    OR pg_temp.match_creator(s,a,x) IS NOT FALSE OR pg_temp.match_creator(a,s,10) IS NOT FALSE
 THEN RAISE EXCEPTION 'SYNTHETIC_PROVENANCE_FAILED'; END IF;
END $$;
SAVEPOINT clean;
GRANT fixture_extra TO fixture_managed;
DO $$ BEGIN IF pg_temp.match_creator('fixture_managed'::regrole,'fixture_creator'::regrole,10) IS NOT FALSE THEN RAISE EXCEPTION 'INCOMING'; END IF; END $$;
ROLLBACK TO clean;
GRANT fixture_managed TO fixture_creator WITH INHERIT TRUE;
DO $$ BEGIN IF pg_temp.match_creator('fixture_managed'::regrole,'fixture_creator'::regrole,10) IS NOT FALSE THEN RAISE EXCEPTION 'INHERIT'; END IF; END $$;
ROLLBACK TO clean;
GRANT fixture_managed TO fixture_creator WITH SET TRUE;
DO $$ BEGIN IF pg_temp.match_creator('fixture_managed'::regrole,'fixture_creator'::regrole,10) IS NOT FALSE THEN RAISE EXCEPTION 'SET'; END IF; END $$;
ROLLBACK TO clean;
REVOKE ADMIN OPTION FOR fixture_managed FROM fixture_creator;
DO $$ BEGIN IF pg_temp.match_creator('fixture_managed'::regrole,'fixture_creator'::regrole,10) IS NOT FALSE THEN RAISE EXCEPTION 'ADMIN'; END IF; END $$;
ROLLBACK TO clean;
-- ADMIN is a persistent delegation capability even when SET and INHERIT start false.
SET LOCAL SESSION AUTHORIZATION fixture_creator;
GRANT fixture_managed TO fixture_extra WITH INHERIT TRUE, SET TRUE;
RESET SESSION AUTHORIZATION;
DO $$ BEGIN
 IF pg_temp.match_creator('fixture_managed'::regrole,'fixture_creator'::regrole,10) IS NOT FALSE
    OR NOT pg_has_role('fixture_extra','fixture_managed','USAGE')
    OR NOT pg_has_role('fixture_extra','fixture_managed','SET')
 THEN RAISE EXCEPTION 'DELEGATION'; END IF;
END $$;
ROLLBACK;
\echo CREATOR_SHAPE_AND_REGRANT_ROLLBACK_PASS

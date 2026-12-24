\set ON_ERROR_STOP on
-- Review candidate only. No role creation, membership changes or base-table grants.
BEGIN;
SET LOCAL search_path=pg_catalog;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='5s';
SELECT set_config('bridge.authority', :'authority', true) AS principal,
       set_config('bridge.actor', :'actor', true) AS subject,
       set_config('bridge.tenant', :'tenant', true) AS org \gset bridge_
DO $guard$
DECLARE
  r pg_roles;
  org text := current_setting('bridge.tenant');
  actor_id integer := current_setting('bridge.actor')::integer;
BEGIN
  SELECT * INTO STRICT r FROM pg_roles WHERE rolname=current_setting('bridge.authority');
  IF current_database() <> 'bridge_disposable' OR current_user=r.rolname
     OR EXISTS(SELECT FROM pg_namespace WHERE nspname IN ('bridge','bridge_retired'))
     OR NOT r.rolcanlogin OR r.rolinherit OR r.rolsuper OR r.rolbypassrls
     OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolconnlimit<>2
     OR EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid OR roleid=r.oid)
     OR EXISTS(SELECT FROM pg_stat_activity WHERE usesysid=r.oid)
     OR has_database_privilege(r.oid,current_database(),'CREATE,TEMPORARY')
     OR EXISTS(SELECT FROM pg_namespace WHERE nspname !~ '^pg_' AND has_schema_privilege(r.oid,oid,'CREATE'))
     OR EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND c.relkind IN ('r','p','v','m','f')
       AND (has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
         OR has_table_privilege(r.oid,c.oid,'DELETE,TRUNCATE,TRIGGER')))
     OR NOT EXISTS(SELECT FROM public."User" u JOIN public."Organization" o ON o.id=u."organizationId"
        WHERE u.id=actor_id AND actor_id>0 AND o.id=org AND o.status='active'
        AND u.role IN ('owner','admin') AND NOT u."restrictedAccess")
  THEN RAISE EXCEPTION 'bridge prerequisites refused'; END IF;
END $guard$;
CREATE SCHEMA bridge;
REVOKE ALL ON SCHEMA bridge FROM PUBLIC;
CREATE VIEW bridge."User" WITH (security_barrier=true) AS
 SELECT id,"organizationId",role,"restrictedAccess","sessionVersion"
 FROM public."User" WHERE id=:'actor'::integer AND "organizationId"=:'tenant';
CREATE VIEW bridge."Organization" WITH (security_barrier=true) AS
 SELECT id,status FROM public."Organization" WHERE id=:'tenant';
CREATE TABLE bridge.state (
 key text PRIMARY KEY CHECK(key ~ '^[0-9a-f]{64}$'),
 version integer NOT NULL CHECK(version>=0),
 expires timestamptz NOT NULL CHECK(isfinite(expires))
);
CREATE INDEX ON bridge.state(expires);
ALTER TABLE bridge.state ENABLE ROW LEVEL SECURITY;
ALTER TABLE bridge.state FORCE ROW LEVEL SECURITY;
CREATE POLICY authority_state ON bridge.state TO :"authority" USING(true)
 WITH CHECK(expires<=now()+interval '1 hour');
REVOKE ALL ON ALL TABLES IN SCHEMA bridge FROM PUBLIC;
GRANT USAGE ON SCHEMA bridge TO :"authority";
GRANT SELECT ON bridge."User",bridge."Organization" TO :"authority";
GRANT SELECT, INSERT, DELETE, UPDATE(version,expires) ON bridge.state TO :"authority";
CREATE TABLE bridge.installation(authority_oid oid PRIMARY KEY, store_oid oid NOT NULL);
INSERT INTO bridge.installation VALUES (:'authority'::regrole,'bridge.state'::regclass);
REVOKE ALL ON bridge.installation FROM PUBLIC;
COMMIT;

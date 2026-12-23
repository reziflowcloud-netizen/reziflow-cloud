-- REVIEW-ONLY bootstrap for a separately approved PRIVATE DATABASE.
-- Run once by its migration owner, with quoted runtime_role/publisher_role parameters.
-- No runtime DDL, no CREATE ROLE/credentials, no paid/cloud provisioning here.
-- PRIVATE DATABASE ONLY: PUBLIC otherwise grants TEMP implicitly to every login.
DO $$ BEGIN EXECUTE format('REVOKE CREATE,TEMPORARY ON DATABASE %I FROM PUBLIC',current_database()); END $$;
CREATE SCHEMA analytics_private;
CREATE SCHEMA mcp_private;
REVOKE ALL ON SCHEMA analytics_private,mcp_private FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA analytics_private,mcp_private REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA analytics_private,mcp_private REVOKE ALL ON SEQUENCES FROM PUBLIC;
CREATE TABLE analytics_private."Release" (organization text NOT NULL,month text NOT NULL,payload jsonb NOT NULL,PRIMARY KEY(organization,month));
CREATE TABLE analytics_private."Quota" (scope text NOT NULL,minute timestamptz NOT NULL,count int NOT NULL CHECK(count>0),PRIMARY KEY(scope,minute));
CREATE TABLE mcp_private."Organization" (organization text PRIMARY KEY,enabled boolean NOT NULL DEFAULT false,consent_actor int,consent_version text,consent_reference text,consent_at timestamptz);
CREATE TABLE mcp_private."Connection" (id text PRIMARY KEY,organization text NOT NULL,actor int NOT NULL,session int NOT NULL,client text NOT NULL,revoked boolean NOT NULL DEFAULT false,created timestamptz NOT NULL DEFAULT now(),expires timestamptz NOT NULL DEFAULT (now()+interval '1 hour'));
CREATE INDEX connection_owner ON mcp_private."Connection" (organization,actor,created);
CREATE TABLE mcp_private."Artifact" (model text NOT NULL,key text NOT NULL,value text NOT NULL,expires timestamptz NOT NULL,consumed bigint,grant_key text,uid text,user_code text,PRIMARY KEY(model,key));
CREATE INDEX artifact_grant ON mcp_private."Artifact" (grant_key);
CREATE INDEX artifact_uid ON mcp_private."Artifact" (model,uid);
CREATE TABLE mcp_private."Quota" (scope text NOT NULL,minute timestamptz NOT NULL,count int NOT NULL CHECK(count>0),PRIMARY KEY(scope,minute));
CREATE TABLE mcp_private."Journal" (id bigserial PRIMARY KEY,connection text NOT NULL,tool text NOT NULL CHECK(tool IN ('analytics_catalog','analytics_summary','transport')),outcome text NOT NULL CHECK(outcome IN ('allowed','denied')),created timestamptz NOT NULL DEFAULT now());
CREATE TABLE mcp_private."ControlAudit" (id bigserial PRIMARY KEY,organization text NOT NULL,actor int NOT NULL,kind text NOT NULL CHECK(kind IN ('org_enabled','org_disabled','connection_revoked')),connection text,policy_version text,reference text,created timestamptz NOT NULL DEFAULT now());
-- Guard managed-project defaults independently of PUBLIC grants.
DO $$ DECLARE r record; t record; BEGIN
  FOR t IN SELECT schemaname,tablename FROM pg_tables WHERE schemaname IN ('analytics_private','mcp_private') LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',t.schemaname,t.tablename);
    EXECUTE format('ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY',t.schemaname,t.tablename);
    EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM PUBLIC',t.schemaname,t.tablename);
    FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') LOOP
      EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM %I',t.schemaname,t.tablename,r.rolname);
    END LOOP;
  END LOOP;
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') LOOP
    EXECUTE format('REVOKE ALL ON SCHEMA analytics_private,mcp_private FROM %I',r.rolname);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA analytics_private,mcp_private REVOKE ALL ON TABLES FROM %I',r.rolname);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA analytics_private,mcp_private REVOKE ALL ON SEQUENCES FROM %I',r.rolname);
    EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA mcp_private FROM %I',r.rolname);
  END LOOP;
END $$;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA mcp_private FROM PUBLIC;
GRANT USAGE ON SCHEMA analytics_private,mcp_private TO :"runtime_role";
GRANT SELECT ON analytics_private."Release" TO :"runtime_role";
GRANT USAGE ON SCHEMA analytics_private TO :"publisher_role";
GRANT SELECT,INSERT ON analytics_private."Release" TO :"publisher_role";
GRANT SELECT,INSERT,UPDATE ON analytics_private."Quota" TO :"publisher_role";
GRANT SELECT,INSERT,UPDATE ON analytics_private."Quota",mcp_private."Quota" TO :"runtime_role";
GRANT SELECT,INSERT ON mcp_private."Organization" TO :"runtime_role";
GRANT UPDATE (enabled,consent_actor,consent_version,consent_reference,consent_at) ON mcp_private."Organization" TO :"runtime_role";
GRANT SELECT ON mcp_private."Connection" TO :"runtime_role";
GRANT INSERT (id,organization,actor,session,client,revoked) ON mcp_private."Connection" TO :"runtime_role";
GRANT UPDATE (revoked) ON mcp_private."Connection" TO :"runtime_role";
GRANT SELECT,INSERT,DELETE ON mcp_private."Artifact" TO :"runtime_role";
GRANT UPDATE (value,expires,consumed,grant_key,uid,user_code) ON mcp_private."Artifact" TO :"runtime_role";
GRANT INSERT ON mcp_private."Journal",mcp_private."ControlAudit" TO :"runtime_role";
GRANT USAGE ON SEQUENCE mcp_private."Journal_id_seq",mcp_private."ControlAudit_id_seq" TO :"runtime_role";
CREATE POLICY release_read ON analytics_private."Release" FOR SELECT TO :"runtime_role",:"publisher_role" USING (true);
CREATE POLICY release_insert ON analytics_private."Release" FOR INSERT TO :"publisher_role" WITH CHECK (true);
CREATE POLICY analytics_quota ON analytics_private."Quota" TO :"runtime_role",:"publisher_role" USING (true) WITH CHECK (true);
CREATE POLICY mcp_org ON mcp_private."Organization" TO :"runtime_role" USING (true) WITH CHECK (true);
CREATE POLICY mcp_connection_read ON mcp_private."Connection" FOR SELECT TO :"runtime_role" USING (true);
CREATE POLICY mcp_connection_insert ON mcp_private."Connection" FOR INSERT TO :"runtime_role" WITH CHECK (NOT revoked);
CREATE POLICY mcp_connection_revoke ON mcp_private."Connection" FOR UPDATE TO :"runtime_role" USING (NOT revoked) WITH CHECK (revoked);
CREATE POLICY mcp_artifact ON mcp_private."Artifact" TO :"runtime_role" USING (true) WITH CHECK (true);
CREATE POLICY mcp_quota ON mcp_private."Quota" TO :"runtime_role" USING (true) WITH CHECK (true);
CREATE POLICY mcp_journal ON mcp_private."Journal" FOR INSERT TO :"runtime_role" WITH CHECK (true);
CREATE POLICY mcp_control ON mcp_private."ControlAudit" FOR INSERT TO :"runtime_role" WITH CHECK (true);
-- Runtime cannot update/delete releases or audit rows, create schema/tables,
-- truncate, set sequences, access CRM or provision other roles. Separate reviewed
-- operator retention may prune expired artifacts/old quotas/audit, never releases.

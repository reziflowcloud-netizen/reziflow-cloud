-- Run only inside the verified CRM operator transaction. Supply :'tenant' and
-- :'actor' from the existing personal identity binding. Provision login/password
-- separately after checking the role. No access for the login or MCP roles.
CREATE ROLE legalhub_testrezidents_current NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 2;
ALTER ROLE legalhub_testrezidents_current SET default_transaction_read_only = on;
ALTER ROLE legalhub_testrezidents_current SET statement_timeout = '4s';
CREATE SCHEMA legalhub_current;
REVOKE ALL ON SCHEMA legalhub_current FROM PUBLIC;

-- The owner supplies access to the underlying relations. The reader has SELECT
-- only on these non-public security-barrier projections. No per-session tenant
-- setting, role inheritance, CRM table grants or global policy changes.
CREATE VIEW legalhub_current."Anchor" WITH (security_barrier=true) AS
 SELECT o.id AS "organizationId", u.id AS actor
 FROM public."Organization" o JOIN public."User" u ON u."organizationId"=o.id
 WHERE o.id=:'tenant' AND o.status='active' AND u.id=:'actor'::int
 AND u.role='admin' AND NOT u."restrictedAccess";
DO $$
BEGIN
 IF (SELECT count(*) FROM legalhub_current."Anchor") <> 1 THEN
   RAISE EXCEPTION 'current reader binding refused';
 END IF;
END $$;

CREATE VIEW legalhub_current."User" WITH (security_barrier=true) AS
 SELECT u.id, u."organizationId",
 CASE WHEN u.id=a.actor THEN u.role END AS role,
 CASE WHEN u.id=a.actor THEN u."restrictedAccess" END AS "restrictedAccess",
 CASE WHEN u.id=a.actor THEN u."sessionVersion" END AS "sessionVersion"
 FROM public."User" u JOIN legalhub_current."Anchor" a USING ("organizationId");
CREATE VIEW legalhub_current."Organization" WITH (security_barrier=true) AS
 SELECT o.id, o.status, jsonb_build_object('staffScopeFilterEnabled',
   (settings->'staffScopeFilterEnabled') IS DISTINCT FROM 'false'::jsonb) AS settings
 FROM public."Organization" o JOIN legalhub_current."Anchor" a ON a."organizationId"=o.id;
CREATE VIEW legalhub_current."Employee" WITH (security_barrier=true) AS
 SELECT id,"organizationId","userId",active
 FROM public."Employee" JOIN legalhub_current."Anchor" USING ("organizationId");
CREATE VIEW legalhub_current."Client" WITH (security_barrier=true) AS
 SELECT id,"organizationId"
 FROM public."Client" JOIN legalhub_current."Anchor" USING ("organizationId");
CREATE VIEW legalhub_current."CaseStatus" WITH (security_barrier=true) AS
 SELECT id,"organizationId",name
 FROM public."CaseStatus" JOIN legalhub_current."Anchor" USING ("organizationId");
CREATE VIEW legalhub_current."LeadStatus" WITH (security_barrier=true) AS
 SELECT id,"organizationId",name
 FROM public."LeadStatus" JOIN legalhub_current."Anchor" USING ("organizationId");
CREATE VIEW legalhub_current."Service" WITH (security_barrier=true) AS
 SELECT id,"organizationId",name
 FROM public."Service" JOIN legalhub_current."Anchor" USING ("organizationId");
CREATE VIEW legalhub_current."Task" WITH (security_barrier=true) AS
 SELECT id,"organizationId","assignedToId","dueDate","createdAt",status
 FROM public."Task" JOIN legalhub_current."Anchor" USING ("organizationId");
CREATE VIEW legalhub_current."Lead" WITH (security_barrier=true) AS
 SELECT id,"organizationId","employeeId","assignedToId",status,
 CASE WHEN source IN ('manual','instagram','facebook','quiz','target','website',
  'facebook_lead_ads','instagram_lead_ads','meta_lead_ads_unknown') THEN source ELSE 'other' END AS source,
 "convertedClientId","convertedAt","createdAt","deadlineAt"
 FROM public."Lead" JOIN legalhub_current."Anchor" USING ("organizationId");
CREATE VIEW legalhub_current."Case" WITH (security_barrier=true) AS
 SELECT id,"organizationId","clientId","serviceId","employeeId","assignedToId",status,
 "totalValue","totalPaid","contractSigned","contractValue","documentsReady",
 "createdAt","contractDate","filingDate","predictedDecisionDate","legalStayDeadline",
 "workContractEndDate","personalAppearDate","cardPickupDate"
 FROM public."Case" JOIN legalhub_current."Anchor" USING ("organizationId");
CREATE VIEW legalhub_current."Payment" WITH (security_barrier=true) AS
 SELECT p.id,p."caseId",p.amount,p.date
 FROM public."Payment" p JOIN legalhub_current."Case" c ON p."caseId"=c.id;
CREATE VIEW legalhub_current."Document" WITH (security_barrier=true) AS
 SELECT d.id,d."caseId"
 FROM public."Document" d JOIN legalhub_current."Case" c ON d."caseId"=c.id;
CREATE VIEW legalhub_current."CaseDocument" WITH (security_barrier=true) AS
 SELECT d.id,d."caseId",d."checklistItemId"
 FROM public."CaseDocument" d JOIN legalhub_current."Case" c ON d."caseId"=c.id;
CREATE VIEW legalhub_current."CaseChecklistItem" WITH (security_barrier=true) AS
 SELECT d.id,d."caseId"
 FROM public."CaseChecklistItem" d JOIN legalhub_current."Case" c ON d."caseId"=c.id;

REVOKE ALL ON ALL TABLES IN SCHEMA legalhub_current FROM PUBLIC;
GRANT USAGE ON SCHEMA legalhub_current TO legalhub_testrezidents_current;
GRANT SELECT ON ALL TABLES IN SCHEMA legalhub_current TO legalhub_testrezidents_current;
DO $$
DECLARE r oid := 'legalhub_testrezidents_current'::regrole;
BEGIN
 IF EXISTS (SELECT FROM pg_catalog.pg_auth_members WHERE member=r)
   OR has_database_privilege(r,current_database(),'CREATE')
   OR EXISTS (SELECT FROM pg_namespace n WHERE n.nspname NOT LIKE 'pg_temp_%'
     AND has_schema_privilege(r,n.oid,'CREATE'))
   OR EXISTS (SELECT FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace
     WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%'
     AND has_schema_privilege(r,n.oid,'USAGE') AND
      (t.relowner=r OR CASE WHEN t.relkind='S' THEN has_sequence_privilege(r,t.oid,'USAGE,UPDATE,SELECT')
       WHEN t.relkind IN ('r','p','v','m','f') THEN
        has_table_privilege(r,t.oid,'DELETE,TRUNCATE,TRIGGER') OR
        has_any_column_privilege(r,t.oid,'INSERT,UPDATE,REFERENCES') OR
        (n.nspname<>'legalhub_current' AND has_any_column_privilege(r,t.oid,'SELECT'))
       ELSE false END))
   OR EXISTS (SELECT FROM pg_proc f WHERE f.pronamespace='public'::regnamespace
     AND f.prosecdef AND has_function_privilege(r,f.oid,'EXECUTE'))
 THEN RAISE EXCEPTION 'unexpected current reader privileges'; END IF;
END $$;

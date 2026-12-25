-- Execute within a locked operator transaction after verifying the physical target,
-- manager, bootstrap and unique personal selector. Only this role receives policies.
CREATE ROLE legalhub_testrezidents_identity NOLOGIN NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 2;
ALTER ROLE legalhub_testrezidents_identity SET default_transaction_read_only = on;
GRANT USAGE ON SCHEMA public TO legalhub_testrezidents_identity;
GRANT SELECT (id,"organizationId",role,"restrictedAccess","sessionVersion")
 ON public."User" TO legalhub_testrezidents_identity;
GRANT SELECT (id,status) ON public."Organization" TO legalhub_testrezidents_identity;
CREATE POLICY lh_identity_allow ON public."User" FOR SELECT TO legalhub_testrezidents_identity
 USING (id=:'actor'::int AND "organizationId"=:'tenant');
CREATE POLICY lh_identity_limit ON public."User" AS RESTRICTIVE FOR SELECT TO legalhub_testrezidents_identity
 USING (id=:'actor'::int AND "organizationId"=:'tenant');
CREATE POLICY lh_identity_allow ON public."Organization" FOR SELECT TO legalhub_testrezidents_identity
 USING (id=:'tenant');
CREATE POLICY lh_identity_limit ON public."Organization" AS RESTRICTIVE FOR SELECT TO legalhub_testrezidents_identity
 USING (id=:'tenant');

-- REVIEW-ONLY profile; never startup SQL or authority to run against CRM.
-- Apply only to an independently approved existing dedicated LOGIN role with
-- NOINHERIT/NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOREPLICATION/NOBYPASSRLS,
-- no incoming/outgoing memberships or owned objects, and a reviewed CONNECTION
-- LIMIT matching the all-revisions hard admission/capacity receipt.
-- No credentials, CREATE ROLE, global RLS, PUBLIC TEMP change or CRM writes.
GRANT USAGE ON SCHEMA public TO :"auth_role";
GRANT SELECT (id,password,email,name,role,"restrictedAccess","avatarUrl","organizationId","sessionVersion") ON public."User" TO :"auth_role";
GRANT SELECT (id,name,status,plan,"billingStatus","trialEndsAt","currentPeriodEndsAt") ON public."Organization" TO :"auth_role";
-- Existing RLS stays enabled/disabled exactly as found; these policies only
-- admit this independently approved role to its already-granted SELECT columns.
CREATE POLICY dedicated_web_auth_v1 ON public."User" FOR SELECT TO :"auth_role" USING (CURRENT_USER = :'auth_role');
CREATE POLICY dedicated_web_auth_v1 ON public."Organization" FOR SELECT TO :"auth_role" USING (CURRENT_USER = :'auth_role');
-- Fixed application queries additionally bind exact approved actor/tenant pairs.
-- This is a column profile, not a row-level database isolation claim. The new
-- runtime checks the actual role, target, TLS and exact effective rights inside
-- each READ ONLY metadata/password lookup transaction before accessing data.

-- REVIEW ONLY. Separately authorized owner operation, never a migration/runtime action.
-- Existing shared application role authority, limited by explicit GRANT and API tenant predicates.
-- No PUBLIC table privilege, BYPASSRLS, disabling RLS, history grant or migration-table policy.
CREATE POLICY legalhub_reader_v1 ON public."Organization" FOR SELECT TO PUBLIC USING (CURRENT_USER = :'reader_role');
CREATE POLICY legalhub_reader_v1 ON public."User" FOR SELECT TO PUBLIC USING (CURRENT_USER = :'reader_role');
CREATE POLICY legalhub_reader_v1 ON public."Lead" FOR SELECT TO PUBLIC USING (CURRENT_USER = :'reader_role');
CREATE POLICY legalhub_reader_v1 ON public."Client" FOR SELECT TO PUBLIC USING (CURRENT_USER = :'reader_role');
CREATE POLICY legalhub_reader_v1 ON public."Case" FOR SELECT TO PUBLIC USING (CURRENT_USER = :'reader_role');
CREATE POLICY legalhub_reader_v1 ON public."Service" FOR SELECT TO PUBLIC USING (CURRENT_USER = :'reader_role');
CREATE POLICY legalhub_reader_v1 ON public."Task" FOR SELECT TO PUBLIC USING (CURRENT_USER = :'reader_role');

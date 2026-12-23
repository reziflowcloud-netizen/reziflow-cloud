-- REVIEW ONLY. Separately authorized owner operation, never a migration/runtime action.
-- Existing shared application role authority, limited by explicit GRANT and API tenant predicates.
-- No PUBLIC table privilege, BYPASSRLS, disabling RLS, history grant or migration-table policy.
CREATE POLICY legalhub_runtime_v1 ON public."Case" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."CaseCustomDate" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."CaseDocument" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."CaseOption" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."CaseStatus" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."Client" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."ClientFamilyLink" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."ClientPhone" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."Comment" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."CustomField" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."CustomFieldValue" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."CustomSection" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."DocUpdate" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."Document" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."DocumentTemplate" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."Employee" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."Lead" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."LeadContactHistory" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."LeadMessage" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."LeadPhone" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."LeadStatus" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."LeadWebhookLog" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."Organization" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."Payment" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."Service" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."StatusHistory" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."Task" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."TaskPriority" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."TravelHistory" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."UiSectionSetting" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');
CREATE POLICY legalhub_runtime_v1 ON public."User" FOR ALL TO PUBLIC USING (CURRENT_USER = :'runtime_role') WITH CHECK (CURRENT_USER = :'runtime_role');

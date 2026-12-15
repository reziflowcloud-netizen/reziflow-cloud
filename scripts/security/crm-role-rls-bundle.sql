-- REVIEW ONLY: one-time authorized owner operation AFTER outbox migration and
-- separately reviewed identity/grant provisioning. Run psql ON_ERROR_STOP=1.
-- Does not enable/disable legacy CRM RLS or add any table/sequence privilege.
-- This transaction installs the exact 38 CRM policies. Outbox policies remain
-- in their separately reviewed cleanup-role-profile.sql operation/profile.
BEGIN;
\ir crm-runtime-rls-profile.sql
\ir crm-analytics-reader-rls-profile.sql
COMMIT;

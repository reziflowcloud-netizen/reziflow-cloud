-- After disabling current reads and verifying the exact existing CRM role,
-- inside one operator transaction. Keep objects for restoration. Other roles,
-- the identity policies and the aggregate pilot are untouched.
ALTER ROLE legalhub_testrezidents_current NOLOGIN;
REVOKE SELECT ON ALL TABLES IN SCHEMA legalhub_current FROM legalhub_testrezidents_current;
REVOKE USAGE ON SCHEMA legalhub_current FROM legalhub_testrezidents_current;

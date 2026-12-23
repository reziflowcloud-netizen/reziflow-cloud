-- REVIEW-ONLY owner procedure. Never invoked by application/migration runtime.
-- Approved role names supplied as psql quoted identifiers; no credentials here.
-- Run only after separately authorized role provisioning and profile review.
GRANT INSERT ON public."DocumentCleanupJob" TO :"runtime_role";
-- PUBLIC receives NO table privileges. Exact current_user predicates keep the
-- same identity boundary without role-OID dependencies in portable DB dumps.
CREATE POLICY cleanup_runtime_enqueue ON public."DocumentCleanupJob"
  FOR INSERT TO PUBLIC WITH CHECK (
    CURRENT_USER = :'runtime_role'
    AND "organizationId" = current_setting('legalhub.cleanup_organization', true)
    AND status='pending' AND attempts=0 AND "leaseUntil" IS NULL
    AND "leaseToken" IS NULL AND "lastError" IS NULL AND length("encryptedPayload")>0
  );
GRANT SELECT ON public."DocumentCleanupJob" TO :"worker_role";
GRANT UPDATE ("encryptedPayload",status,attempts,"notBefore","leaseUntil","leaseToken","lastError","updatedAt")
  ON public."DocumentCleanupJob" TO :"worker_role";
CREATE POLICY cleanup_worker_select ON public."DocumentCleanupJob"
  FOR SELECT TO PUBLIC USING (CURRENT_USER = :'worker_role');
CREATE POLICY cleanup_worker_update ON public."DocumentCleanupJob"
  FOR UPDATE TO PUBLIC USING (CURRENT_USER = :'worker_role') WITH CHECK (CURRENT_USER = :'worker_role');
-- No SELECT/UPDATE/DELETE/TRUNCATE for web runtime, no INSERT/DELETE/TRUNCATE
-- or CRM table access for worker, no history DELETE, owner or BYPASSRLS grants.

-- REVIEW-ONLY owner procedure. Never invoked by application/migration runtime.
-- Approved role names supplied as psql quoted identifiers; no credentials here.
-- Run only after separately authorized role provisioning and profile review.
GRANT INSERT ON public."DocumentCleanupJob" TO :"runtime_role";
CREATE POLICY cleanup_runtime_enqueue ON public."DocumentCleanupJob"
  FOR INSERT TO :"runtime_role" WITH CHECK (
    "organizationId" = current_setting('legalhub.cleanup_organization', true)
    AND status='pending' AND attempts=0 AND "leaseUntil" IS NULL
    AND "leaseToken" IS NULL AND "lastError" IS NULL AND length("encryptedPayload")>0
  );
GRANT SELECT ON public."DocumentCleanupJob" TO :"worker_role";
GRANT UPDATE ("encryptedPayload",status,attempts,"notBefore","leaseUntil","leaseToken","lastError","updatedAt")
  ON public."DocumentCleanupJob" TO :"worker_role";
CREATE POLICY cleanup_worker_select ON public."DocumentCleanupJob"
  FOR SELECT TO :"worker_role" USING (true);
CREATE POLICY cleanup_worker_update ON public."DocumentCleanupJob"
  FOR UPDATE TO :"worker_role" USING (true) WITH CHECK (true);
-- No SELECT/UPDATE/DELETE/TRUNCATE for web runtime, no INSERT/DELETE/TRUNCATE
-- or CRM table access for worker, no history DELETE, owner or BYPASSRLS grants.

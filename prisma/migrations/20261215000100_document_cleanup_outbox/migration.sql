CREATE TABLE "DocumentCleanupJob" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "encryptedPayload" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "notBefore" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leaseUntil" TIMESTAMP(3),
  "leaseToken" TEXT,
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DocumentCleanupJob_status_check" CHECK ("status" IN ('pending','processing','done','manual_review'))
);
CREATE INDEX "DocumentCleanupJob_status_notBefore_leaseUntil_idx" ON "DocumentCleanupJob"("status","notBefore","leaseUntil");
ALTER TABLE "DocumentCleanupJob" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "DocumentCleanupJob" FROM PUBLIC;
-- No runtime grants or PUBLIC default privileges are added here.
-- Hosted use needs separately reviewed private-table privileges and key setup.

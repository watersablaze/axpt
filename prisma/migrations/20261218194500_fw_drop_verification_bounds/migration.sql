BEGIN;
ALTER TABLE "FrenchWardDropFile"
 ADD COLUMN "verificationAttempts" INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN "verificationLeaseId" TEXT,
 ADD COLUMN "verificationLeaseExpiresAt" TIMESTAMP(3),
 ADD COLUMN "rejectedAt" TIMESTAMP(3),
 ADD CONSTRAINT "fw_drop_attempt_bounds" CHECK ("verificationAttempts" BETWEEN 0 AND 3),
 ADD CONSTRAINT "fw_drop_lease_pair" CHECK (("verificationLeaseId" IS NULL) = ("verificationLeaseExpiresAt" IS NULL)),
 ADD CONSTRAINT "fw_drop_terminal_state" CHECK (NOT ("receivedAt" IS NOT NULL AND "rejectedAt" IS NOT NULL) AND (("receivedAt" IS NULL AND "rejectedAt" IS NULL) OR "verificationLeaseId" IS NULL)),
 ADD CONSTRAINT "fw_drop_lease_attempt" CHECK ("verificationLeaseId" IS NULL OR "verificationAttempts" > 0);
COMMIT;

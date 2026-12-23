BEGIN;
CREATE TYPE "FrenchWardDropOriginKind" AS ENUM ('RECIPIENT_INVITATION', 'ADMINISTRATIVE_INTAKE');
ALTER TABLE "FrenchWardDropGrant"
  ADD COLUMN "originKind" "FrenchWardDropOriginKind" NOT NULL DEFAULT 'RECIPIENT_INVITATION',
  ALTER COLUMN "recipientUserId" DROP NOT NULL,
  ALTER COLUMN "recipientName" DROP NOT NULL,
  ALTER COLUMN "credentialHash" DROP NOT NULL,
  ADD CONSTRAINT "fw_drop_origin_identity" CHECK (
    ("originKind" = 'RECIPIENT_INVITATION' AND "recipientUserId" IS NOT NULL AND "recipientName" IS NOT NULL AND "credentialHash" IS NOT NULL)
    OR
    ("originKind" = 'ADMINISTRATIVE_INTAKE' AND "recipientUserId" IS NULL AND "recipientName" IS NULL AND "credentialHash" IS NULL)
  );
CREATE INDEX "FrenchWardDropGrant_originKind_issuedByUserId_expiresAt_idx"
  ON "FrenchWardDropGrant"("originKind", "issuedByUserId", "expiresAt");
COMMIT;

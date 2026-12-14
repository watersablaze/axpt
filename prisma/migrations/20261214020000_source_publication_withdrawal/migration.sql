-- Separate canonical publication standing proposal. Recognition copy only.
BEGIN;

CREATE TABLE "SourcePublicationWithdrawal" (
  "publicationReference" TEXT NOT NULL,
  "publicationRevision" INTEGER NOT NULL,
  "publicationDigest" TEXT NOT NULL,
  "decisionEvidenceReference" TEXT NOT NULL,
  "decisionEvidenceDigest" TEXT NOT NULL,
  "decisionByUserId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "withdrawnByUserId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "withdrawnAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reason" TEXT NOT NULL,
  CONSTRAINT "source_publication_withdrawal_pkey" PRIMARY KEY ("publicationReference", "publicationRevision"),
  CONSTRAINT "source_publication_withdrawal_tov4_check" CHECK (
    "publicationReference" = 'FW-TOV-2026-001' AND "publicationRevision" = 4
    AND "publicationDigest" = 'f03209d6eeeec1baed8689b318bae4896083c50629cfb34fbbc72e2f3a4bc101'
    AND length(btrim("decisionEvidenceReference")) BETWEEN 1 AND 191
    AND "decisionEvidenceDigest" ~ '^[0-9a-f]{64}$'
    AND length(btrim("reason")) BETWEEN 1 AND 500
  )
);

COMMIT;

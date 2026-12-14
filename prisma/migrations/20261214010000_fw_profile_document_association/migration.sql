-- AXPT-FW-PROFILE-C07D. Recognition copy only.
-- Target migration: prisma/migrations/<assigned_timestamp>_fw_profile_document_association/migration.sql
BEGIN;

CREATE TABLE "ProfileDocumentAssociation" (
  "id" TEXT PRIMARY KEY,
  "profileReference" TEXT NOT NULL,
  "profileEdition" INTEGER NOT NULL,
  "contextKey" TEXT NOT NULL,
  "publicationKind" TEXT NOT NULL,
  "publicationReference" TEXT NOT NULL,
  "publicationVersion" INTEGER NOT NULL,
  "publicationDigest" TEXT NOT NULL,
  "instrumentVersionId" TEXT,
  "position" INTEGER NOT NULL,
  "rowRevision" INTEGER NOT NULL DEFAULT 1,
  "createdByUserId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "updatedByUserId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "removedAt" TIMESTAMP(3),
  CONSTRAINT "fw_profile_assoc_identity_key"
    UNIQUE ("profileReference", "profileEdition", "contextKey", "publicationKind", "publicationReference", "publicationVersion"),
  CONSTRAINT "fw_profile_assoc_edition_check"
    CHECK ("profileReference" = 'FW-PROFILE-2026-001' AND "profileEdition" = 4),
  CONSTRAINT "fw_profile_assoc_context_check"
    CHECK ("contextKey" ~ '^(desk|domain:(source|leadership|ethos|relations|presence|verification)(:[a-z0-9-]{1,64})?)$'),
  CONSTRAINT "fw_profile_assoc_binding_check"
    CHECK (
      ("publicationKind" = 'TOV_REVISION' AND "publicationReference" = 'FW-TOV-2026-001'
        AND "publicationVersion" = 4 AND "instrumentVersionId" IS NULL
        AND "publicationDigest" = 'f03209d6eeeec1baed8689b318bae4896083c50629cfb34fbbc72e2f3a4bc101')
      OR ("publicationKind" = 'SOURCE_PROJECTION' AND "publicationReference" = 'BAF-SAI-2026-001'
        AND "publicationVersion" = 1 AND "instrumentVersionId" IS NOT NULL)
      OR ("publicationKind" = 'STUDIO_EDITION' AND "instrumentVersionId" IS NOT NULL
        AND "publicationVersion" = 1 AND (
          ("publicationReference" = 'FW-BAF-TRUST-2026-001' AND
            "publicationDigest" = 'c3bd9ee3eb60a3ce049b780eba8f55492ae4cf92e71597b9e74775271a415089')
          OR ("publicationReference" = 'FW-BAF-RESELLER-2026-001' AND
            "publicationDigest" = '3f3021ae8e6af6052a18a9579ae5e54948f1a1af4a2ceec68d3e7378f90077eb')
          OR "publicationReference" IN ('FW-AOI-2024-001', 'FW-KG-PA-DOC-2026-001')
        ))
    ),
  CONSTRAINT "fw_profile_assoc_reference_check"
    CHECK ("publicationReference" ~ '^[A-Z0-9][A-Z0-9-]{1,95}$'),
  CONSTRAINT "fw_profile_assoc_digest_check" CHECK ("publicationDigest" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "fw_profile_assoc_positive_check"
    CHECK ("publicationVersion" > 0 AND "position" > 0 AND "rowRevision" > 0),
  CONSTRAINT "fw_profile_assoc_version_fk"
    FOREIGN KEY ("instrumentVersionId") REFERENCES "InstrumentVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX "fw_profile_assoc_active_context_idx" ON "ProfileDocumentAssociation"
  ("profileReference", "profileEdition", "contextKey", "position", "id")
  WHERE "removedAt" IS NULL;

COMMIT;

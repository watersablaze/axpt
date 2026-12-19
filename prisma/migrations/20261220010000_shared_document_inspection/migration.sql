BEGIN;
CREATE TYPE "DocumentInspectionDisposition" AS ENUM ('PENDING_SCAN','SCAN_PASSED','THREAT_DETECTED','UNSCANNABLE','SCAN_FAILED','INTEGRITY_FAILED');
CREATE TABLE "DocumentInspection" (
  "id" TEXT PRIMARY KEY,
  "sourceDomain" TEXT NOT NULL,
  "receiptId" TEXT NOT NULL,
  "originKind" TEXT NOT NULL,
  "principalId" TEXT NOT NULL,
  "grantId" TEXT,
  "storageKey" TEXT NOT NULL,
  "sha256" TEXT NOT NULL CHECK ("sha256" ~ '^[a-f0-9]{64}$'),
  "etag" TEXT NOT NULL CHECK (length("etag") > 0),
  "byteLength" INTEGER NOT NULL CHECK ("byteLength" BETWEEN 1 AND 262144000),
  "mediaType" TEXT NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL,
  "disposition" "DocumentInspectionDisposition" NOT NULL DEFAULT 'PENDING_SCAN',
  "attempt" INTEGER NOT NULL DEFAULT 0 CHECK ("attempt" BETWEEN 0 AND 3),
  "leaseId" TEXT,
  "workerId" TEXT,
  "leaseExpiresAt" TIMESTAMP(3),
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT (clock_timestamp() AT TIME ZONE 'UTC'),
  "effectiveEventId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT (clock_timestamp() AT TIME ZONE 'UTC'),
  CONSTRAINT "DocumentInspection_receipt_key" UNIQUE ("sourceDomain","receiptId"),
  CONSTRAINT "DocumentInspection_origin_check" CHECK (("originKind"='RECIPIENT_GRANT' AND "grantId" IS NOT NULL AND length("grantId")>0) OR ("originKind"='ADMINISTRATIVE' AND "grantId" IS NULL)),
  CHECK (length("sourceDomain")>0 AND length("receiptId")>0 AND length("principalId")>0 AND length("storageKey")>0 AND length("mediaType")>0),
  CHECK (("leaseId" IS NULL AND "workerId" IS NULL AND "leaseExpiresAt" IS NULL) OR
    ("leaseId" IS NOT NULL AND "workerId" IS NOT NULL AND "leaseExpiresAt" IS NOT NULL AND "disposition"='PENDING_SCAN' AND "attempt">0)),
  CHECK ("disposition" NOT IN ('SCAN_PASSED','THREAT_DETECTED','UNSCANNABLE','INTEGRITY_FAILED') OR "effectiveEventId" IS NOT NULL)
);
CREATE INDEX "DocumentInspection_claim_idx" ON "DocumentInspection"("disposition","nextAttemptAt","createdAt");
CREATE INDEX "DocumentInspection_expiry_idx" ON "DocumentInspection"("leaseExpiresAt");
CREATE TABLE "DocumentInspectionEvent" (
  "id" TEXT PRIMARY KEY,
  "inspectionId" TEXT NOT NULL REFERENCES "DocumentInspection"("id") ON DELETE RESTRICT,
  "attempt" INTEGER NOT NULL CHECK ("attempt" BETWEEN 1 AND 3),
  "leaseId" TEXT NOT NULL,
  "workerId" TEXT NOT NULL,
  "disposition" "DocumentInspectionDisposition" NOT NULL CHECK ("disposition" <> 'PENDING_SCAN'),
  "evidence" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT (clock_timestamp() AT TIME ZONE 'UTC'),
  UNIQUE("inspectionId","attempt"),
  UNIQUE("inspectionId","id")
);
ALTER TABLE "DocumentInspection" ADD CONSTRAINT "DocumentInspection_effective_event_fk" FOREIGN KEY ("id","effectiveEventId") REFERENCES "DocumentInspectionEvent"("inspectionId","id") ON DELETE RESTRICT;
CREATE FUNCTION "reject_document_inspection_event_mutation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Document inspection evidence is append-only';
END;
$$;
CREATE TRIGGER "DocumentInspectionEvent_append_only" BEFORE UPDATE OR DELETE ON "DocumentInspectionEvent"
 FOR EACH ROW EXECUTE FUNCTION "reject_document_inspection_event_mutation"();
COMMIT;

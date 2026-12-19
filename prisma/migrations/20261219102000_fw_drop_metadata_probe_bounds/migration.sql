BEGIN;
ALTER TABLE "FrenchWardDropGrant"
  ADD COLUMN "metadataProbeCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "metadataProbeUntil" TIMESTAMP(3),
  ADD CONSTRAINT "fw_drop_metadata_probe_count" CHECK ("metadataProbeCount" BETWEEN 0 AND 1000),
  ADD CONSTRAINT "fw_drop_metadata_probe_pair" CHECK (("metadataProbeCount" = 0) = ("metadataProbeUntil" IS NULL));
COMMIT;

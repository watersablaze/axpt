BEGIN;

CREATE TABLE "StudioRoomManifest" (
  "roomId" TEXT PRIMARY KEY REFERENCES "CommunicationOperationalRoom"("id") ON DELETE RESTRICT,
  "reference" TEXT NOT NULL UNIQUE CHECK ("reference" ~ '^[A-Z0-9][A-Z0-9-]{2,79}$'),
  "originLabel" TEXT NOT NULL CHECK (length(btrim("originLabel")) BETWEEN 1 AND 191),
  "audienceLabel" TEXT NOT NULL CHECK (length(btrim("audienceLabel")) BETWEEN 1 AND 191),
  "purpose" TEXT NOT NULL CHECK (length(btrim("purpose")) BETWEEN 1 AND 4000),
  "state" TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("state" IN ('DRAFT', 'OPEN', 'CLOSED')),
  "receptionVersionId" TEXT REFERENCES "InstrumentVersion"("id") ON DELETE RESTRICT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ("state" <> 'OPEN' OR "receptionVersionId" IS NOT NULL)
);

CREATE TABLE "StudioRoomPublication" (
  "id" TEXT PRIMARY KEY,
  "roomId" TEXT NOT NULL REFERENCES "StudioRoomManifest"("roomId") ON DELETE RESTRICT,
  "position" INTEGER NOT NULL CHECK ("position" > 0),
  "versionId" TEXT REFERENCES "InstrumentVersion"("id") ON DELETE RESTRICT,
  "releaseId" TEXT REFERENCES "CommercialUtilityPackResourceRelease"("id") ON DELETE RESTRICT,
  "revisionDigest" TEXT,
  CHECK (("versionId" IS NOT NULL AND "releaseId" IS NULL AND "revisionDigest" IS NULL)
      OR ("versionId" IS NULL AND "releaseId" IS NOT NULL AND "revisionDigest" IS NOT NULL
          AND "revisionDigest" ~ '^[a-f0-9]{64}$')),
  UNIQUE ("roomId", "position"),
  UNIQUE ("roomId", "versionId"),
  UNIQUE ("roomId", "releaseId", "revisionDigest")
);

CREATE FUNCTION studio_room_pin_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target_state TEXT;
BEGIN
  IF TG_TABLE_NAME = 'StudioRoomManifest' THEN
    IF NEW."receptionVersionId" IS NULL THEN RETURN NEW; END IF;
    SELECT status::text INTO target_state FROM "InstrumentVersion"
      WHERE id = NEW."receptionVersionId" FOR SHARE;
    IF target_state IS DISTINCT FROM 'ISSUED' THEN
      RAISE EXCEPTION 'Room reception requires an issued edition' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW."versionId" IS NOT NULL THEN
    SELECT status::text INTO target_state FROM "InstrumentVersion"
      WHERE id = NEW."versionId" FOR SHARE;
    IF target_state IS DISTINCT FROM 'ISSUED' THEN
      RAISE EXCEPTION 'Room publication requires an issued edition' USING ERRCODE = '23514';
    END IF;
  ELSE
    SELECT state::text INTO target_state FROM "CommercialUtilityPackResourceRelease"
      WHERE id = NEW."releaseId" FOR SHARE;
    IF target_state IS DISTINCT FROM 'RELEASED' THEN
      RAISE EXCEPTION 'Room publication requires a released resource' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER studio_room_reception_guard BEFORE INSERT OR UPDATE OF "receptionVersionId"
ON "StudioRoomManifest" FOR EACH ROW EXECUTE FUNCTION studio_room_pin_guard();

CREATE TRIGGER studio_room_publication_guard BEFORE INSERT OR UPDATE OF "versionId", "releaseId", "revisionDigest"
ON "StudioRoomPublication" FOR EACH ROW EXECUTE FUNCTION studio_room_pin_guard();

CREATE TABLE "InstrumentEditionArtifact" (
  "id" TEXT PRIMARY KEY,
  "versionId" TEXT NOT NULL REFERENCES "InstrumentVersion"("id") ON DELETE RESTRICT,
  "label" TEXT NOT NULL CHECK (length(btrim("label")) BETWEEN 1 AND 191),
  "mediaType" TEXT NOT NULL CHECK ("mediaType" IN ('application/pdf', 'image/jpeg', 'video/mp4')),
  "byteLength" INTEGER NOT NULL CHECK ("byteLength" BETWEEN 1 AND 8388608),
  "sha256" TEXT NOT NULL CHECK ("sha256" ~ '^[a-f0-9]{64}$'),
  "storageKey" TEXT NOT NULL UNIQUE,
  "sealedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("versionId", "sha256"),
  CHECK ("storageKey" = 'instruments/edition-artifacts/' || "versionId" || '/' || "sha256")
);

CREATE FUNCTION studio_artifact_draft_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE edition_id TEXT;
DECLARE edition_state TEXT;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF OLD."sealedAt" IS NOT NULL THEN
      RAISE EXCEPTION 'Edition artifact is sealed' USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'UPDATE' AND (to_jsonb(NEW) - 'sealedAt') IS DISTINCT FROM (to_jsonb(OLD) - 'sealedAt') THEN
      RAISE EXCEPTION 'Artifact binding cannot be replaced' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN edition_id := OLD."versionId"; ELSE edition_id := NEW."versionId"; END IF;
  SELECT status::text INTO edition_state FROM "InstrumentVersion" WHERE id = edition_id FOR UPDATE;
  IF edition_state IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'Edition artifact requires a draft edition' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER studio_artifact_draft_guard BEFORE INSERT OR UPDATE OR DELETE
ON "InstrumentEditionArtifact" FOR EACH ROW EXECUTE FUNCTION studio_artifact_draft_guard();

CREATE FUNCTION studio_artifact_seal_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."sealedAt" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "InstrumentVersion"
    WHERE id = NEW."versionId" AND status = 'ISSUED' AND "issuedAt" = NEW."sealedAt"
  ) THEN RAISE EXCEPTION 'Artifact seal requires matching edition issuance' USING ERRCODE = '23514'; END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER studio_artifact_seal_guard AFTER INSERT OR UPDATE
ON "InstrumentEditionArtifact" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION studio_artifact_seal_guard();

CREATE FUNCTION studio_edition_artifact_issuance_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'ISSUED' AND EXISTS (
    SELECT 1 FROM "InstrumentEditionArtifact" WHERE "versionId" = NEW.id
      AND ("sealedAt" IS NULL OR NEW."issuedAt" IS NULL OR "sealedAt" IS DISTINCT FROM NEW."issuedAt")
  ) THEN RAISE EXCEPTION 'Seal approved artifacts with edition issuance' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER studio_edition_artifact_issuance_guard BEFORE UPDATE OF status, "issuedAt" ON "InstrumentVersion"
FOR EACH ROW EXECUTE FUNCTION studio_edition_artifact_issuance_guard();

COMMIT;

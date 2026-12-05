BEGIN;

CREATE TYPE "NativePublicationMode" AS ENUM ('NATIVE', 'HYBRID');
CREATE TYPE "NativePresentationProfile" AS ENUM ('EDITORIAL', 'FORMAL');

CREATE TABLE "InstrumentNativePublication" (
  "versionId" TEXT PRIMARY KEY REFERENCES "InstrumentVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "mode" "NativePublicationMode" NOT NULL,
  "profile" "NativePresentationProfile" NOT NULL,
  "payload" JSONB NOT NULL CHECK (jsonb_typeof("payload") = 'object'),
  "digest" TEXT NOT NULL CHECK ("digest" ~ '^[a-f0-9]{64}$'),
  "revision" INTEGER NOT NULL DEFAULT 1 CHECK ("revision" > 0),
  "sealedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE FUNCTION "guard_instrument_native_publication"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_status "InstrumentVersionStatus";
DECLARE version_id TEXT;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF OLD."sealedAt" IS NOT NULL THEN
      RAISE EXCEPTION 'Native publication is sealed' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD."versionId" <> NEW."versionId" THEN
    RAISE EXCEPTION 'Native publication edition is fixed' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN version_id := OLD."versionId"; ELSE version_id := NEW."versionId"; END IF;
  SELECT status INTO parent_status FROM "InstrumentVersion" WHERE id = version_id FOR UPDATE;
  IF parent_status IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'Native publication requires a draft edition' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "instrument_native_publication_draft_guard"
  BEFORE INSERT OR UPDATE OR DELETE ON "InstrumentNativePublication"
  FOR EACH ROW EXECUTE FUNCTION "guard_instrument_native_publication"();

CREATE FUNCTION "guard_native_edition_issuance"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'ISSUED' AND EXISTS (
    SELECT 1 FROM "InstrumentNativePublication"
    WHERE "versionId" = NEW.id AND "sealedAt" IS NULL
  ) THEN
    RAISE EXCEPTION 'Native publication must be sealed before issuance' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "instrument_version_native_issuance_guard"
  BEFORE UPDATE OF status ON "InstrumentVersion"
  FOR EACH ROW EXECUTE FUNCTION "guard_native_edition_issuance"();

CREATE FUNCTION "guard_native_publication_seal"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."sealedAt" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "InstrumentVersion"
    WHERE id = NEW."versionId" AND status = 'ISSUED' AND "issuedAt" = NEW."sealedAt"
  ) THEN
    RAISE EXCEPTION 'Native publication must seal with its issued edition' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "instrument_native_publication_seal_guard"
  AFTER INSERT OR UPDATE ON "InstrumentNativePublication"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "guard_native_publication_seal"();

COMMIT;

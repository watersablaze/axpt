BEGIN;
CREATE TYPE "DocumentDropReceptionScope" AS ENUM ('FRENCH_WARD', 'AXPT_INSTITUTIONAL');
ALTER TABLE "FrenchWardDropGrant"
  ADD COLUMN "receptionScope" "DocumentDropReceptionScope" NOT NULL DEFAULT 'FRENCH_WARD',
  ADD COLUMN "institutionReference" TEXT,
  ADD COLUMN "institutionName" TEXT,
  ADD COLUMN "representativeCapacity" TEXT,
  ADD COLUMN "recognitionBasis" TEXT,
  ADD COLUMN "invitedEmail" TEXT,
  ADD CONSTRAINT "fw_drop_reception_context_check" CHECK (
    ("receptionScope" = 'FRENCH_WARD' AND "institutionReference" IS NULL AND "institutionName" IS NULL
      AND "representativeCapacity" IS NULL AND "recognitionBasis" IS NULL AND "invitedEmail" IS NULL)
    OR
    ("receptionScope" = 'AXPT_INSTITUTIONAL' AND "originKind" = 'RECIPIENT_INVITATION'
      AND "institutionReference" IS NOT NULL AND "institutionReference" ~ '^[A-Z0-9][A-Z0-9._:-]{0,95}$'
      AND "institutionName" IS NOT NULL AND char_length(btrim("institutionName")) BETWEEN 1 AND 160
      AND "representativeCapacity" IS NOT NULL AND char_length(btrim("representativeCapacity")) BETWEEN 1 AND 160
      AND "recognitionBasis" IS NOT NULL AND char_length(btrim("recognitionBasis")) BETWEEN 1 AND 400
      AND "invitedEmail" IS NOT NULL AND char_length("invitedEmail") BETWEEN 3 AND 254
      AND "invitedEmail" = lower(btrim("invitedEmail")))
  );
CREATE INDEX "fw_drop_reception_context_idx"
  ON "FrenchWardDropGrant"("receptionScope", "institutionReference", "issuedAt");

-- Scope and institutional attribution are custody identity, not mutable inbox metadata.
CREATE FUNCTION "fw_drop_preserve_reception_context"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(OLD."receptionScope",OLD."institutionReference",OLD."institutionName",OLD."representativeCapacity",OLD."recognitionBasis",OLD."invitedEmail")
     IS DISTINCT FROM ROW(NEW."receptionScope",NEW."institutionReference",NEW."institutionName",NEW."representativeCapacity",NEW."recognitionBasis",NEW."invitedEmail")
     OR (OLD."receptionScope" = 'AXPT_INSTITUTIONAL' AND
         ROW(OLD."originKind",OLD."recipientUserId",OLD."recipientName",OLD."credentialHash",OLD."issuedByUserId",OLD."issuedAt",OLD."expiresAt")
         IS DISTINCT FROM
         ROW(NEW."originKind",NEW."recipientUserId",NEW."recipientName",NEW."credentialHash",NEW."issuedByUserId",NEW."issuedAt",NEW."expiresAt"))
     OR (OLD."receptionScope" = 'AXPT_INSTITUTIONAL' AND OLD."revokedAt" IS NOT NULL AND
         ROW(OLD."revokedAt",OLD."revokedByUserId") IS DISTINCT FROM ROW(NEW."revokedAt",NEW."revokedByUserId")) THEN
    RAISE EXCEPTION 'Document reception context is immutable';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "fw_drop_reception_context_immutable" BEFORE UPDATE ON "FrenchWardDropGrant"
  FOR EACH ROW EXECUTE FUNCTION "fw_drop_preserve_reception_context"();
COMMIT;

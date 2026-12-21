BEGIN;
ALTER TABLE "FrenchWardDropGrant" ADD COLUMN "verificationMethod" TEXT;
-- Existing immutable institutional invitation lineage already identifies the
-- method; this labels the invitation, not a claim that its named user logged in.
UPDATE "FrenchWardDropGrant" SET "verificationMethod"='INVITATION_POSSESSION' WHERE "receptionScope"='AXPT_INSTITUTIONAL';
ALTER TABLE "FrenchWardDropGrant" ADD CONSTRAINT "fw_drop_verification_method_check" CHECK (
 ("receptionScope"='FRENCH_WARD' AND "verificationMethod" IS NULL)
 OR ("receptionScope"='AXPT_INSTITUTIONAL' AND "verificationMethod" IS NOT NULL AND "verificationMethod"='INVITATION_POSSESSION')
);
CREATE FUNCTION "fw_drop_preserve_verification_method"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD."verificationMethod" IS DISTINCT FROM NEW."verificationMethod" THEN
  RAISE EXCEPTION 'Document reception verification method is immutable';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER "fw_drop_verification_method_immutable" BEFORE UPDATE ON "FrenchWardDropGrant"
 FOR EACH ROW EXECUTE FUNCTION "fw_drop_preserve_verification_method"();
-- Preserve the receipt-to-invitation attribution, including after revocation.
CREATE FUNCTION "fw_drop_preserve_reservation_lineage"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF ROW(OLD.id,OLD."grantId",OLD."storageKey",OLD."reservedAt",OLD."byteLength",OLD."mediaType",OLD."originalName",OLD.context,OLD.notes)
    IS DISTINCT FROM ROW(NEW.id,NEW."grantId",NEW."storageKey",NEW."reservedAt",NEW."byteLength",NEW."mediaType",NEW."originalName",NEW.context,NEW.notes)
 AND EXISTS (SELECT 1 FROM "FrenchWardDropGrant" WHERE id IN (OLD."grantId",NEW."grantId") AND "receptionScope"='AXPT_INSTITUTIONAL') THEN
   RAISE EXCEPTION 'Institutional reservation lineage is immutable';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER "fw_drop_reservation_lineage_immutable" BEFORE UPDATE ON "FrenchWardDropFile"
 FOR EACH ROW EXECUTE FUNCTION "fw_drop_preserve_reservation_lineage"();
COMMIT;

-- DROP-02X: durable French-Ward attribution.
-- Existing AXPT enforcement and trigger bindings retained.

CREATE OR REPLACE FUNCTION "fw_drop_preserve_reception_context"() RETURNS trigger LANGUAGE plpgsql AS $$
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
  
  -- French-Ward durable originating attribution.
  IF OLD."receptionScope" = 'FRENCH_WARD' AND (
    OLD."originKind" IS DISTINCT FROM NEW."originKind"
    OR (
      OLD."originKind" = 'RECIPIENT_INVITATION'
      AND OLD."recipientUserId"
          IS DISTINCT FROM NEW."recipientUserId"
    )
  ) THEN
    RAISE EXCEPTION
      'French-Ward originating attribution is immutable';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION "fw_drop_preserve_reservation_lineage"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF ROW(OLD.id,OLD."grantId",OLD."storageKey",OLD."reservedAt",OLD."byteLength",OLD."mediaType",OLD."originalName",OLD.context,OLD.notes)
    IS DISTINCT FROM ROW(NEW.id,NEW."grantId",NEW."storageKey",NEW."reservedAt",NEW."byteLength",NEW."mediaType",NEW."originalName",NEW.context,NEW.notes)
 AND EXISTS (SELECT 1 FROM "FrenchWardDropGrant" WHERE id IN (OLD."grantId",NEW."grantId") AND "receptionScope"='AXPT_INSTITUTIONAL') THEN
   RAISE EXCEPTION 'Institutional reservation lineage is immutable';
 END IF;
 
  -- Preserve French-Ward reservation-to-grant attribution.
  IF OLD."grantId" IS DISTINCT FROM NEW."grantId"
     AND EXISTS (
       SELECT 1
       FROM "FrenchWardDropGrant"
       WHERE id IN (OLD."grantId", NEW."grantId")
         AND "receptionScope" = 'FRENCH_WARD'
     )
  THEN
    RAISE EXCEPTION
      'French-Ward reservation grant attribution is immutable';
  END IF;

  -- DROP-03C: preserve the original reservation age input.
  IF OLD."reservedAt" IS DISTINCT FROM NEW."reservedAt"
     AND EXISTS (
       SELECT 1
       FROM "FrenchWardDropGrant"
       WHERE id IN (OLD."grantId", NEW."grantId")
         AND "receptionScope" = 'FRENCH_WARD'
     )
  THEN
    RAISE EXCEPTION
      'French-Ward reservation timestamp is immutable';
  END IF;

  -- DROP-03C: preserve the original reserved byte allocation.
  IF OLD."byteLength" IS DISTINCT FROM NEW."byteLength"
     AND EXISTS (
       SELECT 1
       FROM "FrenchWardDropGrant"
       WHERE id IN (OLD."grantId", NEW."grantId")
         AND "receptionScope" = 'FRENCH_WARD'
     )
  THEN
    RAISE EXCEPTION
      'French-Ward reserved byte length is immutable';
  END IF;

  RETURN NEW;
END;
$$;

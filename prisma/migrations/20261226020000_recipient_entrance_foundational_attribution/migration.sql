-- Confined foundational recipient attribution.
-- Existing challenge classifications remain unchanged.

ALTER TABLE "RecipientEntranceChallenge"
  ADD COLUMN "foundationalInvitationId" TEXT,
  ADD COLUMN "foundationalAgreementSha256" TEXT;

ALTER TABLE "RecipientEntranceChallenge"
  ADD CONSTRAINT "RecipientEntrance_foundation_pair_check"
  CHECK (
    (
      "foundationalInvitationId" IS NULL
      AND "foundationalAgreementSha256" IS NULL
    )
    OR
    (
      "foundationalInvitationId" IS NOT NULL
      AND length("foundationalInvitationId") > 0
      AND "foundationalAgreementSha256" IS NOT NULL
      AND "foundationalAgreementSha256" ~ '^[a-f0-9]{64}$'
      AND "destination" = '/chambers/komaas'
      AND "institutionalGrantId" IS NULL
      AND "publicationAuthorityId" IS NULL
    )
  );


-- A challenge cannot be reassigned to another foundation.

CREATE FUNCTION axpt_preserve_recipient_foundation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."foundationalInvitationId"
       IS DISTINCT FROM OLD."foundationalInvitationId"
     OR NEW."foundationalAgreementSha256"
       IS DISTINCT FROM OLD."foundationalAgreementSha256"
  THEN
    RAISE EXCEPTION 'Foundational attribution is immutable';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "RecipientEntrance_foundation_immutable"
BEFORE UPDATE OF
  "foundationalInvitationId",
  "foundationalAgreementSha256"
ON "RecipientEntranceChallenge"
FOR EACH ROW
EXECUTE FUNCTION axpt_preserve_recipient_foundation();

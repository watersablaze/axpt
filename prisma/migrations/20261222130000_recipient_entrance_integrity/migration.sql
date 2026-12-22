-- AXPT-AUTH-ENTRANCE-03B
-- Durable Profile authentication persistence.
-- Canonical institutional authority preserved.

CREATE FUNCTION axpt_recipient_authorization_write_fence(
  grant_id text,
  publication_id text
)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  -- Always acquire grant before publication authority.
  -- Same-value writes preserve institutional semantics
  -- while establishing new PostgreSQL row versions.

  UPDATE "InstitutionalAccessGrant"
  SET "revokedAt" = "revokedAt"
  WHERE id = grant_id
    AND "revokedAt" IS NULL
    AND "issuedAt" <=
      (clock_timestamp() AT TIME ZONE 'UTC')
    AND "expiresAt" >
      (clock_timestamp() AT TIME ZONE 'UTC');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RECIPIENT_GRANT_FENCE_DENIED';
  END IF;

  IF publication_id IS NOT NULL THEN

    UPDATE "InstrumentAuthority"
    SET "revokedAt" = "revokedAt"
    WHERE id = publication_id
      AND "revokedAt" IS NULL
      AND "effectiveAt" <=
        (clock_timestamp() AT TIME ZONE 'UTC')
      AND (
        "expiresAt" IS NULL
        OR "expiresAt" >
          (clock_timestamp() AT TIME ZONE 'UTC')
      );

    IF NOT FOUND THEN
      RAISE EXCEPTION 'RECIPIENT_PUBLICATION_FENCE_DENIED';
    END IF;

  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION axpt_recipient_entrance_insert_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  grant_row "InstitutionalAccessGrant"%ROWTYPE;
  authority_row "InstrumentAuthority"%ROWTYPE;
BEGIN
  IF NEW.destination NOT IN (
    '/french-ward/profile',
    '/french-ward/profile/edition-04'
  ) THEN
    IF NEW."institutionalGrantId" IS NOT NULL
       OR NEW."publicationAuthorityId" IS NOT NULL
    THEN
      RAISE EXCEPTION 'RECIPIENT_ATTRIBUTION_SCOPE_DENIED';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW."issuedAt" >
       (clock_timestamp() AT TIME ZONE 'UTC')
     OR NEW."expiresAt" <=
       (clock_timestamp() AT TIME ZONE 'UTC')
     OR NEW."expiresAt" <= NEW."issuedAt"
  THEN
    RAISE EXCEPTION 'RECIPIENT_ISSUANCE_TIME_DENIED';
  END IF;

  IF NEW."institutionalGrantId" IS NULL
     OR NEW."revokedAt" IS NOT NULL
     OR NEW."consumedAt" IS NOT NULL
     OR NEW."sessionId" IS NOT NULL
  THEN
    RAISE EXCEPTION 'RECIPIENT_ATTRIBUTION_REQUIRED';
  END IF;

  SELECT *
  INTO grant_row
  FROM "InstitutionalAccessGrant"
  WHERE id = NEW."institutionalGrantId"
  FOR NO KEY UPDATE;

  IF NOT FOUND
     OR grant_row."revokedAt" IS NOT NULL
     OR grant_row."recipientUserId"
          IS DISTINCT FROM NEW."userId"
     OR grant_row."recipientEmail"
          IS DISTINCT FROM NEW."recipientEmail"
     OR grant_row."scope"::text <> 'PROFILE_VIEW'
     OR grant_row."issuedAt" > (clock_timestamp() AT TIME ZONE 'UTC')
     OR grant_row."expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC')
  THEN
    RAISE EXCEPTION 'RECIPIENT_GRANT_BINDING_DENIED';
  END IF;

  IF NEW.destination = '/french-ward/profile/edition-04' THEN

    IF NEW."publicationAuthorityId" IS NULL
       OR grant_row."resourceVersion" <> 4
       OR grant_row."resourceReference"
          <> 'FW-PROFILE-2026-001'
    THEN
      RAISE EXCEPTION 'RECIPIENT_PUBLICATION_BINDING_REQUIRED';
    END IF;

    SELECT *
    INTO authority_row
    FROM "InstrumentAuthority"
    WHERE id = NEW."publicationAuthorityId"
    FOR NO KEY UPDATE;

    IF NOT FOUND
       OR authority_row."revokedAt" IS NOT NULL
       OR authority_row."effectiveAt" > (clock_timestamp() AT TIME ZONE 'UTC')
       OR (
         authority_row."expiresAt" IS NOT NULL
         AND authority_row."expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC')
       )
    THEN
      RAISE EXCEPTION 'RECIPIENT_PUBLICATION_BINDING_DENIED';
    END IF;

    -- Structural attribution only.
    -- Canonical publication verification remains application-owned.

    IF authority_row.action
         IS DISTINCT FROM 'ISSUE_NATIVE_EDITION'
       OR NOT EXISTS (
         SELECT 1
         FROM "InstitutionalInstrument" AS i
         JOIN "InstrumentVersion" AS v
           ON v."instrumentId" = i.id
         WHERE i.id = authority_row."instrumentId"
           AND i.reference = grant_row."resourceReference"
           AND v.number = grant_row."resourceVersion"
           AND authority_row."authorityKey" =
             'NATIVE_EDITION_ISSUANCE:' || v.id
           AND authority_row.conditions->>'versionId' = v.id
           AND authority_row.conditions->'edition' =
             to_jsonb(v.number)
       )
    THEN
      RAISE EXCEPTION 'RECIPIENT_PUBLICATION_LINEAGE_DENIED';
    END IF;

  ELSE

    IF NEW."publicationAuthorityId" IS NOT NULL
       OR grant_row."resourceVersion" <> 3
       OR grant_row."resourceReference"
          <> 'FW-PROFILE-2026-001'
    THEN
      RAISE EXCEPTION 'RECIPIENT_PROFILE_BINDING_DENIED';
    END IF;

  END IF;

  PERFORM axpt_recipient_authorization_write_fence(
    NEW."institutionalGrantId",
    NEW."publicationAuthorityId"
  );

  IF NEW."expiresAt" <=
       (clock_timestamp() AT TIME ZONE 'UTC')
  THEN
    RAISE EXCEPTION 'RECIPIENT_ISSUANCE_EXPIRED';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION axpt_recipient_entrance_update_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  session_row "Session"%ROWTYPE;
BEGIN
  IF OLD."institutionalGrantId"
       IS DISTINCT FROM NEW."institutionalGrantId"
     OR OLD."publicationAuthorityId"
       IS DISTINCT FROM NEW."publicationAuthorityId"
     OR OLD."userId" IS DISTINCT FROM NEW."userId"
     OR OLD."recipientEmail"
       IS DISTINCT FROM NEW."recipientEmail"
     OR OLD.destination IS DISTINCT FROM NEW.destination
     OR OLD."credentialHash"
       IS DISTINCT FROM NEW."credentialHash"
     OR OLD.policy IS DISTINCT FROM NEW.policy
     OR OLD."issuedAt" IS DISTINCT FROM NEW."issuedAt"
     OR OLD."expiresAt" IS DISTINCT FROM NEW."expiresAt"
  THEN
    RAISE EXCEPTION 'RECIPIENT_ATTRIBUTION_IMMUTABLE';
  END IF;

  IF OLD."revokedAt" IS NOT NULL
     AND OLD."revokedAt" IS DISTINCT FROM NEW."revokedAt"
  THEN
    RAISE EXCEPTION 'RECIPIENT_RETIREMENT_TERMINAL';
  END IF;

  IF OLD."consumedAt" IS NOT NULL
     AND OLD."consumedAt" IS DISTINCT FROM NEW."consumedAt"
  THEN
    RAISE EXCEPTION 'RECIPIENT_CONSUMPTION_TERMINAL';
  END IF;

  IF OLD."sessionId" IS NOT NULL
     AND OLD."sessionId" IS DISTINCT FROM NEW."sessionId"
  THEN
    RAISE EXCEPTION 'RECIPIENT_SESSION_BINDING_IMMUTABLE';
  END IF;

  IF OLD."revokedAt" IS NOT NULL
     AND (
       OLD."consumedAt" IS DISTINCT FROM NEW."consumedAt"
       OR OLD."sessionId" IS DISTINCT FROM NEW."sessionId"
     )
  THEN
    RAISE EXCEPTION 'RECIPIENT_RETIRED_BINDING_DENIED';
  END IF;

  IF NEW.destination IN (
    '/french-ward/profile',
    '/french-ward/profile/edition-04'
  ) AND (
    (
      OLD."consumedAt" IS NULL
      AND NEW."consumedAt" IS NOT NULL
    )
    OR (
      OLD."sessionId" IS NULL
      AND NEW."sessionId" IS NOT NULL
    )
  ) THEN

    IF NEW."revokedAt" IS NOT NULL
       OR NEW."consumedAt" IS NULL
       OR NEW."consumedAt" < NEW."issuedAt"
       OR NEW."consumedAt" >= NEW."expiresAt"
       OR NEW."consumedAt" >
         (clock_timestamp() AT TIME ZONE 'UTC')
       OR NEW."expiresAt" <=
         (clock_timestamp() AT TIME ZONE 'UTC')
    THEN
      RAISE EXCEPTION 'RECIPIENT_CONSUMPTION_TIME_DENIED';
    END IF;

    PERFORM axpt_recipient_authorization_write_fence(
      NEW."institutionalGrantId",
      NEW."publicationAuthorityId"
    );

    IF NEW."expiresAt" <=
         (clock_timestamp() AT TIME ZONE 'UTC')
    THEN
      RAISE EXCEPTION 'RECIPIENT_CONSUMPTION_EXPIRED';
    END IF;

  END IF;

  -- Validate the initial restricted session binding.

  IF OLD."sessionId" IS NULL
     AND NEW."sessionId" IS NOT NULL
  THEN
    IF NEW."consumedAt" IS NULL
       OR NEW."revokedAt" IS NOT NULL
       OR NEW."consumedAt" < NEW."issuedAt"
       OR NEW."consumedAt" >= NEW."expiresAt"
    THEN
      RAISE EXCEPTION 'RECIPIENT_SESSION_CONSUMPTION_DENIED';
    END IF;

    SELECT *
    INTO session_row
    FROM "Session"
    WHERE id = NEW."sessionId"
    FOR SHARE;

    IF NOT FOUND
       OR session_row."userId"
          IS DISTINCT FROM NEW."userId"
       OR session_row."authenticationMethod"::text
          <> 'RECIPIENT_EMAIL_LINK'
       OR session_row.status <> 'active'
       OR session_row."tokenId" IS NULL
       OR session_row."endedAt" IS NOT NULL
       OR session_row."invalidatedAt" IS NOT NULL
       OR session_row."expiresAt" IS NULL
       OR session_row."expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC')
       OR session_row."startedAt" < NEW."consumedAt"
    THEN
      RAISE EXCEPTION 'RECIPIENT_SESSION_BINDING_DENIED';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION axpt_retire_recipient_entrance_authority()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  retired_at timestamp;
BEGIN
  IF OLD."revokedAt" IS NOT NULL
     OR NEW."revokedAt" IS NULL
  THEN
    RETURN NEW;
  END IF;

  retired_at := clock_timestamp() AT TIME ZONE 'UTC';

  IF TG_TABLE_NAME = 'InstitutionalAccessGrant' THEN

    WITH retired AS (
      UPDATE "RecipientEntranceChallenge"
      SET "revokedAt" = GREATEST(retired_at, "issuedAt")
      WHERE "institutionalGrantId" = NEW.id
        AND "revokedAt" IS NULL
      RETURNING "sessionId", "userId"
    )
    UPDATE "Session" AS s
    SET "invalidatedAt" = retired_at
    FROM retired AS r
    WHERE s.id = r."sessionId"
      AND s."userId" = r."userId"
      AND s."authenticationMethod" = 'RECIPIENT_EMAIL_LINK'
      AND s."invalidatedAt" IS NULL;

  ELSIF TG_TABLE_NAME = 'InstrumentAuthority' THEN

    WITH retired AS (
      UPDATE "RecipientEntranceChallenge"
      SET "revokedAt" = GREATEST(retired_at, "issuedAt")
      WHERE "publicationAuthorityId" = NEW.id
        AND "revokedAt" IS NULL
      RETURNING "sessionId", "userId"
    )
    UPDATE "Session" AS s
    SET "invalidatedAt" = retired_at
    FROM retired AS r
    WHERE s.id = r."sessionId"
      AND s."userId" = r."userId"
      AND s."authenticationMethod" = 'RECIPIENT_EMAIL_LINK'
      AND s."invalidatedAt" IS NULL;

  ELSE
    RAISE EXCEPTION 'RECIPIENT_WITHDRAWAL_SOURCE_DENIED';
  END IF;

  RETURN NEW;
END;
$$;

-- Preserve Profile credential retirement evidence.
-- Retention and eventual disposal require a separate policy.

CREATE FUNCTION axpt_recipient_challenge_delete_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.destination IN (
    '/french-ward/profile',
    '/french-ward/profile/edition-04'
  ) THEN
    RAISE EXCEPTION 'RECIPIENT_CHALLENGE_CUSTODY_REQUIRED';
  END IF;

  RETURN OLD;
END;
$$;

CREATE TRIGGER recipient_challenge_delete_guard
BEFORE DELETE ON "RecipientEntranceChallenge"
FOR EACH ROW
EXECUTE FUNCTION axpt_recipient_challenge_delete_guard();

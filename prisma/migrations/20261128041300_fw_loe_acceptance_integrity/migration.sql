-- PROPOSAL ONLY. Apply after 01,02,03 only in a separately authorized disposable rehearsal.
-- Do not execute against any database under current authorization.
-- Protect exact acceptance event by its LOE marker and canonical grant scope.
CREATE FUNCTION loe_protect_access_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "FrenchWardLoeSubmission" s WHERE s."accessEventId"=OLD.id)
    OR (OLD.type='INTAKE_SUBMITTED' AND (
      OLD.metadata->>'resourceReference'='french-ward:loe-intake:v1'
      OR OLD.metadata->>'intakeKind'='FW_LOE'
      OR EXISTS (SELECT 1 FROM "InstitutionalAccessGrant" g WHERE g.id=OLD."grantId" AND g.scope='LOE_INTAKE_ACCESS')
    )) THEN RAISE EXCEPTION 'LOE acceptance event immutable'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF NEW.type='INTAKE_SUBMITTED' AND (NEW.metadata->>'resourceReference'='french-ward:loe-intake:v1' OR NEW.metadata->>'intakeKind'='FW_LOE' OR EXISTS (SELECT 1 FROM "InstitutionalAccessGrant" g WHERE g.id=NEW."grantId" AND g.scope='LOE_INTAKE_ACCESS')) THEN
    RAISE EXCEPTION 'LOE acceptance event must be inserted';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER loe_access_event_guard BEFORE UPDATE OR DELETE ON "InstitutionalAccessEvent" FOR EACH ROW EXECUTE FUNCTION loe_protect_access_event();
-- One exact accepted pair, validated on final transaction state, not intermediate order.
CREATE FUNCTION loe_check_acceptance(p_inv text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE i "FrenchWardLoeInvitation"%ROWTYPE; s "FrenchWardLoeSubmission"%ROWTYPE; e "InstitutionalAccessEvent"%ROWTYPE;
BEGIN
  SELECT * INTO STRICT i FROM "FrenchWardLoeInvitation" WHERE id=p_inv;
  SELECT * INTO s FROM "FrenchWardLoeSubmission" WHERE "invitationId"=p_inv;
  IF (i.status='CONSUMED') IS DISTINCT FROM (s.id IS NOT NULL) THEN RAISE EXCEPTION 'LOE consumption/submission mismatch'; END IF;
  IF s.id IS NULL THEN
    IF i.status IN ('PREPARED','ISSUED') AND EXISTS (SELECT 1 FROM "FrenchWardLoeSubmission" x WHERE x."nominationId"=i."nominationId") THEN RAISE EXCEPTION 'Completed nomination cannot be reissued'; END IF;
    RETURN;
  END IF;
  SELECT * INTO STRICT e FROM "InstitutionalAccessEvent" WHERE id=s."accessEventId";
  IF i."consumedAt" IS DISTINCT FROM s."submittedAt" OR i."issuedAt" IS NULL OR i."issuedAt">s."submittedAt" OR i."expiresAt"<=s."submittedAt"
    OR s."authenticatedEmail" IS DISTINCT FROM i."recipientEmail"
    OR s."declarationVersion" IS DISTINCT FROM i."declarationVersion"
    OR s."declarationSnapshot" IS DISTINCT FROM i."declarationSnapshot"
    OR s."declarationDigest" IS DISTINCT FROM i."declarationDigest"
    OR e.type IS DISTINCT FROM 'INTAKE_SUBMITTED'::"InstitutionalAccessEventType"
    OR e."occurredAt" IS DISTINCT FROM s."submittedAt"
    OR e.metadata->>'action' IS DISTINCT FROM 'SUBMIT_INTAKE'
    OR e.metadata->>'resourceReference' IS DISTINCT FROM 'french-ward:loe-intake:v1'
    OR e.metadata->'resourceVersion' IS DISTINCT FROM '1'::jsonb
    OR e.metadata->>'intakeKind' IS DISTINCT FROM 'FW_LOE'
    OR e.metadata->>'intakeId' IS DISTINCT FROM s.id
    OR e.metadata->>'intakeReference' IS DISTINCT FROM s.reference
  THEN RAISE EXCEPTION 'LOE accepted evidence mismatch'; END IF;
  IF EXISTS (SELECT 1 FROM "FrenchWardLoeInvitation" x WHERE x."nominationId"=i."nominationId" AND x.id<>i.id AND x.status IN ('PREPARED','ISSUED')) THEN RAISE EXCEPTION 'Completed nomination has competing invitation'; END IF;
END $$;
CREATE FUNCTION loe_check_invitation_trigger() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM loe_check_acceptance(NEW.id); RETURN NULL; END $$;
CREATE FUNCTION loe_check_submission_trigger() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM loe_check_acceptance(NEW."invitationId"); RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER loe_invitation_acceptance AFTER INSERT OR UPDATE ON "FrenchWardLoeInvitation" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION loe_check_invitation_trigger();
CREATE CONSTRAINT TRIGGER loe_submission_acceptance AFTER INSERT ON "FrenchWardLoeSubmission" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION loe_check_submission_trigger();
CREATE FUNCTION loe_check_event_trigger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.type='INTAKE_SUBMITTED' AND (NEW.metadata->>'resourceReference'='french-ward:loe-intake:v1' OR NEW.metadata->>'intakeKind'='FW_LOE' OR EXISTS (SELECT 1 FROM "InstitutionalAccessGrant" g WHERE g.id=NEW."grantId" AND g.scope='LOE_INTAKE_ACCESS')) THEN
   IF NOT EXISTS (SELECT 1 FROM "FrenchWardLoeSubmission" s WHERE s."accessEventId"=NEW.id) THEN RAISE EXCEPTION 'Orphan LOE acceptance event'; END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER loe_event_acceptance AFTER INSERT ON "InstitutionalAccessEvent" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION loe_check_event_trigger();
-- Preserve lineage fields of proposed records; lifecycle mutations must still be authorized and audited by service.
CREATE FUNCTION loe_guard_lineage() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE allowed text[];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'LOE lineage deletion denied'; END IF;
 allowed := CASE TG_TABLE_NAME WHEN 'FrenchWardLoeNomination' THEN ARRAY['state','reviewedByUserId','reviewedAt'] ELSE ARRAY['state','effectiveAt','revokedAt'] END;
 IF (to_jsonb(NEW)-allowed) IS DISTINCT FROM (to_jsonb(OLD)-allowed) THEN RAISE EXCEPTION 'LOE lineage immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER loe_binding_lineage BEFORE UPDATE OR DELETE ON "InstitutionalCoordinationBinding" FOR EACH ROW EXECUTE FUNCTION loe_guard_lineage();
CREATE TRIGGER loe_member_lineage BEFORE UPDATE OR DELETE ON "InstitutionalCoordinationMember" FOR EACH ROW EXECUTE FUNCTION loe_guard_lineage();
CREATE TRIGGER loe_nomination_lineage BEFORE UPDATE OR DELETE ON "FrenchWardLoeNomination" FOR EACH ROW EXECUTE FUNCTION loe_guard_lineage();
-- Runtime role topology, state lifecycle guards, grant/request identity freeze, event-consumer compatibility,
-- cross-transaction races and parent identity-update restrictions remain required qualifications.

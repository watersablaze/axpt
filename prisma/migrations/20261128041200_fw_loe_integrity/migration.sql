-- PROPOSAL ONLY. Not approved or executed.
-- Supplemental delta to 1B5R; review with base SQL before qualification.
ALTER TABLE "FrenchWardLoeInvitation" ADD COLUMN "issuedAt" TIMESTAMP(3);
ALTER TABLE "FrenchWardLoeSubmission" ADD COLUMN "requestId" TEXT NOT NULL;
ALTER TABLE "FrenchWardLoeInvitation" ADD CONSTRAINT "loe_inv_request_tuple"
 UNIQUE ("id","requestId");
ALTER TABLE "FrenchWardLoeSubmission" ADD CONSTRAINT "loe_sub_inv_request"
 FOREIGN KEY ("invitationId","requestId") REFERENCES "FrenchWardLoeInvitation"("id","requestId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "InstitutionalAccessEvent" ADD CONSTRAINT "loe_access_event_tuple"
 UNIQUE ("id","requestId","grantId","actorUserId");
ALTER TABLE "FrenchWardLoeSubmission" ADD CONSTRAINT "loe_sub_event_tuple"
 FOREIGN KEY ("accessEventId","requestId","grantId","recipientUserId")
 REFERENCES "InstitutionalAccessEvent"("id","requestId","grantId","actorUserId")
 ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE FUNCTION loe_invitation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'LOE invitation deletion denied'; END IF;
 IF TG_OP = 'INSERT' THEN
   IF NEW.status <> 'PREPARED' OR NEW."issuedAt" IS NOT NULL THEN
     RAISE EXCEPTION 'LOE invitation must begin prepared';
   END IF;
   RETURN NEW;
 END IF;
 IF OLD.status IN ('CONSUMED','EXPIRED','REVOKED') THEN
   RAISE EXCEPTION 'Terminal LOE invitation';
 END IF;
 IF NOT ((OLD.status = 'PREPARED' AND NEW.status IN ('ISSUED','EXPIRED','REVOKED'))
 OR (OLD.status = 'ISSUED' AND NEW.status IN ('CONSUMED','EXPIRED','REVOKED'))) THEN
   RAISE EXCEPTION 'Invalid LOE invitation transition';
 END IF;
 IF (to_jsonb(NEW) - ARRAY['status','issuedAt','revokedAt','consumedAt'])
    IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status','issuedAt','revokedAt','consumedAt']) THEN
   RAISE EXCEPTION 'LOE invitation immutable fields';
 END IF;
 IF OLD."issuedAt" IS NOT NULL AND NEW."issuedAt" IS DISTINCT FROM OLD."issuedAt" THEN
   RAISE EXCEPTION 'LOE issuedAt immutable';
 END IF;
 IF NEW.status IN ('ISSUED','CONSUMED') AND NEW."issuedAt" IS NULL THEN
   RAISE EXCEPTION 'LOE issuance timestamp required';
 END IF;
 IF OLD.status = 'PREPARED' AND NEW.status <> 'ISSUED' AND NEW."issuedAt" IS NOT NULL THEN
   RAISE EXCEPTION 'Unissued LOE cannot gain issuance timestamp';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER loe_invitation_guard_trigger BEFORE INSERT OR UPDATE OR DELETE
 ON "FrenchWardLoeInvitation" FOR EACH ROW EXECUTE FUNCTION loe_invitation_guard();
-- OPEN: enforce event type and immutable referenced event metadata,
-- deferred cross-record consistency for consumed invitation and submission,
-- runtime role privileges and writer compatibility.

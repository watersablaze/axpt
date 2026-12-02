-- PROPOSAL ONLY. DO NOT EXECUTE. Conditional identity mapping; no data migration.

-- Scope registered in phase 01; separate committed migration required.

CREATE TYPE "LoeCoordinationState" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'REVOKED');

CREATE TYPE "LoeNominationState" AS ENUM ('NOMINATED', 'UNDER_REVIEW', 'AUTHORIZED', 'DECLINED', 'WITHDRAWN');

CREATE TYPE "LoeInvitationState" AS ENUM ('PREPARED', 'ISSUED', 'EXPIRED', 'REVOKED', 'CONSUMED');

CREATE TABLE "InstitutionalCoordinationBinding" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "reference" TEXT NOT NULL UNIQUE,
  "instrumentId" TEXT NOT NULL,
  "instrumentVersionId" TEXT NOT NULL,
  "institutionPartyId" TEXT NOT NULL,
  "representativePartyId" TEXT NOT NULL,
  "representativeUserId" TEXT NOT NULL,
  "authorityId" TEXT NOT NULL,
  "evidenceId" TEXT NOT NULL,
  "roomId" TEXT NOT NULL,
  "state" "LoeCoordinationState" NOT NULL DEFAULT 'PENDING',
  "effectiveAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("instrumentId") REFERENCES "InstitutionalInstrument"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("instrumentVersionId") REFERENCES "InstrumentVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("institutionPartyId") REFERENCES "InstrumentParty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("representativePartyId") REFERENCES "InstrumentParty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("representativeUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("authorityId") REFERENCES "InstrumentAuthority"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("evidenceId") REFERENCES "InstrumentEvidence"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("roomId") REFERENCES "CommunicationOperationalRoom"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  UNIQUE ("instrumentId", "institutionPartyId", "roomId", "authorityId")
);

CREATE INDEX ON "InstitutionalCoordinationBinding" ("instrumentId");

CREATE INDEX ON "InstitutionalCoordinationBinding" ("instrumentVersionId");

CREATE INDEX ON "InstitutionalCoordinationBinding" ("institutionPartyId");

CREATE INDEX ON "InstitutionalCoordinationBinding" ("representativePartyId");

CREATE INDEX ON "InstitutionalCoordinationBinding" ("representativeUserId");

CREATE INDEX ON "InstitutionalCoordinationBinding" ("authorityId");

CREATE INDEX ON "InstitutionalCoordinationBinding" ("evidenceId");

CREATE INDEX ON "InstitutionalCoordinationBinding" ("roomId");

CREATE TABLE "InstitutionalCoordinationMember" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "instrumentId" TEXT NOT NULL,
  "bindingId" TEXT NOT NULL,
  "institutionPartyId" TEXT NOT NULL,
  "evidenceId" TEXT NOT NULL,
  "admittedByUserId" TEXT NOT NULL,
  "state" "LoeCoordinationState" NOT NULL DEFAULT 'PENDING',
  "effectiveAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("bindingId") REFERENCES "InstitutionalCoordinationBinding"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("institutionPartyId") REFERENCES "InstrumentParty"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("evidenceId") REFERENCES "InstrumentEvidence"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("admittedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  UNIQUE ("bindingId", "institutionPartyId")
);

CREATE INDEX ON "InstitutionalCoordinationMember" ("bindingId");

CREATE INDEX ON "InstitutionalCoordinationMember" ("institutionPartyId");

CREATE INDEX ON "InstitutionalCoordinationMember" ("evidenceId");

CREATE INDEX ON "InstitutionalCoordinationMember" ("admittedByUserId");

CREATE TABLE "FrenchWardLoeNomination" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "reference" TEXT NOT NULL UNIQUE,
  "memberId" TEXT NOT NULL,
  "nominatorUserId" TEXT NOT NULL,
  "recipientName" TEXT NOT NULL,
  "recipientEmail" TEXT NOT NULL,
  "recipientPosition" TEXT NOT NULL,
  "purpose" TEXT NOT NULL,
  "state" "LoeNominationState" NOT NULL DEFAULT 'NOMINATED',
  "reviewedByUserId" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("memberId") REFERENCES "InstitutionalCoordinationMember"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("nominatorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX ON "FrenchWardLoeNomination" ("memberId");

CREATE INDEX ON "FrenchWardLoeNomination" ("nominatorUserId");

CREATE INDEX ON "FrenchWardLoeNomination" ("reviewedByUserId");

CREATE TABLE "FrenchWardLoeInvitation" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "reference" TEXT NOT NULL UNIQUE,
  "nominationId" TEXT NOT NULL,
  "requestId" TEXT NOT NULL UNIQUE,
  "grantId" TEXT NOT NULL UNIQUE,
  "recipientUserId" TEXT NOT NULL,
  "recipientEmail" TEXT NOT NULL,
  "issuedByUserId" TEXT NOT NULL,
  "governingOfficerId" TEXT NOT NULL,
  "status" "LoeInvitationState" NOT NULL DEFAULT 'PREPARED',
  "credentialHash" TEXT NOT NULL UNIQUE,
  "declarationVersion" TEXT NOT NULL,
  "declarationSnapshot" JSONB NOT NULL,
  "declarationDigest" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("nominationId") REFERENCES "FrenchWardLoeNomination"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("requestId") REFERENCES "InstitutionalAccessRequest"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("grantId") REFERENCES "InstitutionalAccessGrant"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("recipientUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("issuedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("governingOfficerId") REFERENCES "FrenchWardGoverningOfficer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX ON "FrenchWardLoeInvitation" ("nominationId");

CREATE INDEX ON "FrenchWardLoeInvitation" ("recipientUserId");

CREATE INDEX ON "FrenchWardLoeInvitation" ("issuedByUserId");

CREATE INDEX ON "FrenchWardLoeInvitation" ("governingOfficerId");

CREATE TABLE "FrenchWardLoeSubmission" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "reference" TEXT NOT NULL UNIQUE,
  "invitationId" TEXT NOT NULL UNIQUE,
  "grantId" TEXT NOT NULL UNIQUE,
  "recipientUserId" TEXT NOT NULL,
  "nominationId" TEXT NOT NULL UNIQUE,
  "authenticationEvidenceReference" TEXT NOT NULL UNIQUE,
  "authenticatedEmail" TEXT NOT NULL,
  "authenticationMethod" TEXT NOT NULL,
  "authenticationVerifiedAt" TIMESTAMP(3) NOT NULL,
  "authenticationPolicyVersion" TEXT NOT NULL,
  "authenticationEvidence" JSONB NOT NULL,
  "authenticationEvidenceDigest" TEXT NOT NULL,
  "accessEventId" TEXT NOT NULL UNIQUE,
  "particulars" JSONB NOT NULL,
  "declarationVersion" TEXT NOT NULL,
  "declarationSnapshot" JSONB NOT NULL,
  "declarationDigest" TEXT NOT NULL,
  "submissionDigest" TEXT NOT NULL,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("invitationId") REFERENCES "FrenchWardLoeInvitation"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("grantId") REFERENCES "InstitutionalAccessGrant"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("recipientUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("nominationId") REFERENCES "FrenchWardLoeNomination"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("accessEventId") REFERENCES "InstitutionalAccessEvent"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX ON "FrenchWardLoeSubmission" ("recipientUserId");



CREATE TABLE "FrenchWardLoeEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "invitationId" TEXT,
  "nominationId" TEXT NOT NULL,
  "actorUserId" TEXT,
  "kind" TEXT NOT NULL,
  "eventKey" TEXT NOT NULL UNIQUE,
  "metadata" JSONB NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("invitationId") REFERENCES "FrenchWardLoeInvitation"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("nominationId") REFERENCES "FrenchWardLoeNomination"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX ON "FrenchWardLoeEvent" ("invitationId");

CREATE INDEX ON "FrenchWardLoeEvent" ("nominationId");

CREATE INDEX ON "FrenchWardLoeEvent" ("actorUserId");


ALTER TABLE "InstrumentParty" ADD CONSTRAINT "loe_instrumentparty_0" UNIQUE ("id", "instrumentId");

ALTER TABLE "InstrumentParty" ADD CONSTRAINT "loe_instrumentparty_1" UNIQUE ("id", "instrumentId", "userId");

ALTER TABLE "InstrumentVersion" ADD CONSTRAINT "loe_instrumentversion_0" UNIQUE ("id", "instrumentId");

ALTER TABLE "InstrumentEvidence" ADD CONSTRAINT "loe_instrumentevidence_0" UNIQUE ("id", "instrumentId");

ALTER TABLE "InstrumentAuthority" ADD CONSTRAINT "loe_instrumentauthority_0" UNIQUE ("id", "instrumentId", "holderPartyId");

ALTER TABLE "InstitutionalCoordinationBinding" ADD CONSTRAINT "loe_institutionalcoordinationbinding_0" UNIQUE ("id", "instrumentId");

ALTER TABLE "InstitutionalAccessGrant" ADD CONSTRAINT "loe_institutionalaccessgrant_0" UNIQUE ("id", "requestId", "recipientUserId");

ALTER TABLE "FrenchWardLoeInvitation" ADD CONSTRAINT "loe_frenchwardloeinvitation_0" UNIQUE ("id", "grantId", "recipientUserId", "nominationId");

ALTER TABLE "InstitutionalCoordinationBinding" ADD CONSTRAINT "loe_binding_instrumentVersionId" FOREIGN KEY ("instrumentVersionId", "instrumentId") REFERENCES "InstrumentVersion" ("id", "instrumentId") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstitutionalCoordinationBinding" ADD CONSTRAINT "loe_binding_institutionPartyId" FOREIGN KEY ("institutionPartyId", "instrumentId") REFERENCES "InstrumentParty" ("id", "instrumentId") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstitutionalCoordinationBinding" ADD CONSTRAINT "loe_binding_evidenceId" FOREIGN KEY ("evidenceId", "instrumentId") REFERENCES "InstrumentEvidence" ("id", "instrumentId") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstitutionalCoordinationBinding" ADD CONSTRAINT "loe_binding_rep" FOREIGN KEY ("representativePartyId", "instrumentId", "representativeUserId") REFERENCES "InstrumentParty" ("id", "instrumentId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstitutionalCoordinationBinding" ADD CONSTRAINT "loe_binding_authority" FOREIGN KEY ("authorityId", "instrumentId", "representativePartyId") REFERENCES "InstrumentAuthority" ("id", "instrumentId", "holderPartyId") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstitutionalCoordinationMember" ADD CONSTRAINT "loe_member_bindingId" FOREIGN KEY ("bindingId", "instrumentId") REFERENCES "InstitutionalCoordinationBinding" ("id", "instrumentId") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstitutionalCoordinationMember" ADD CONSTRAINT "loe_member_institutionPartyId" FOREIGN KEY ("institutionPartyId", "instrumentId") REFERENCES "InstrumentParty" ("id", "instrumentId") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstitutionalCoordinationMember" ADD CONSTRAINT "loe_member_evidenceId" FOREIGN KEY ("evidenceId", "instrumentId") REFERENCES "InstrumentEvidence" ("id", "instrumentId") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "FrenchWardLoeInvitation" ADD CONSTRAINT "loe_invitation_grant" FOREIGN KEY ("grantId", "requestId", "recipientUserId") REFERENCES "InstitutionalAccessGrant" ("id", "requestId", "recipientUserId") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "FrenchWardLoeSubmission" ADD CONSTRAINT "loe_submission_invitation" FOREIGN KEY ("invitationId", "grantId", "recipientUserId", "nominationId") REFERENCES "FrenchWardLoeInvitation" ("id", "grantId", "recipientUserId", "nominationId") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE UNIQUE INDEX "loe_one_operative_invitation" ON "FrenchWardLoeInvitation" ("nominationId") WHERE "status" IN ('PREPARED','ISSUED');
ALTER TABLE "FrenchWardLoeInvitation" ADD CONSTRAINT "loe_invitation_lifecycle" CHECK (
 ("status" IN ('PREPARED','ISSUED','EXPIRED') AND "consumedAt" IS NULL AND "revokedAt" IS NULL) OR
 ("status" = 'REVOKED' AND "revokedAt" IS NOT NULL AND "consumedAt" IS NULL) OR
 ("status" = 'CONSUMED' AND "consumedAt" IS NOT NULL AND "revokedAt" IS NULL));
CREATE FUNCTION "loe_reject_history_mutation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'LOE history is append-only' USING ERRCODE = '55000'; END; $$;
CREATE TRIGGER "loe_submission_immutable" BEFORE UPDATE OR DELETE ON "FrenchWardLoeSubmission" FOR EACH ROW EXECUTE FUNCTION "loe_reject_history_mutation"();
CREATE TRIGGER "loe_event_immutable" BEFORE UPDATE OR DELETE ON "FrenchWardLoeEvent" FOR EACH ROW EXECUTE FUNCTION "loe_reject_history_mutation"();
-- Runtime role must not own these tables or have TRUNCATE, DDL, trigger-disable or bypass privileges.
-- Exact runtime role/grant statements withheld until topology is qualified.
-- Mandatory locked checks: resource scope/version, request approval, email, evidence acceptance,
-- governing identity, declaration snapshot, event attribution, room binding, and nomination completion.
-- No issuance or reissuance when an accepted submission exists; enforce under nomination lock.

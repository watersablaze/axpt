-- REVIEW ONLY. Never execute without separately authorized disposable target.

BEGIN;

CREATE UNIQUE INDEX "ida_auth_lineage_uq" ON "InstrumentAuthority" ("instrumentId", "id");

CREATE UNIQUE INDEX "ida_evidence_lineage_uq" ON "InstrumentEvidence" ("instrumentId", "id");

CREATE UNIQUE INDEX "ida_party_lineage_uq" ON "InstrumentParty" ("instrumentId", "id");

CREATE TABLE "InstrumentDelegationAcceptance" (
  "id" TEXT NOT NULL,
  "instrumentId" TEXT NOT NULL,
  "delegatedAuthorityId" TEXT NOT NULL,
  "holderPartyId" TEXT NOT NULL,
  "recipientUserId" TEXT NOT NULL,
  "issuerAuthorityId" TEXT NOT NULL,
  "issuerPartyId" TEXT NOT NULL,
  "issuerUserId" TEXT NOT NULL,
  "evidenceId" TEXT NOT NULL,
  "evidenceContentHash" TEXT NOT NULL,
  "acceptorAuthorityId" TEXT NOT NULL,
  "acceptorPartyId" TEXT NOT NULL,
  "acceptedByUserId" TEXT NOT NULL,
  "contractVersion" INTEGER NOT NULL DEFAULT 1,
  "action" TEXT NOT NULL,
  "resourceReference" TEXT NOT NULL,
  "capability" TEXT NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3) NOT NULL,
  "effectiveAt" TIMESTAMP(3) NOT NULL,
  "expiresAt" TIMESTAMP(3),
  "withdrawnAt" TIMESTAMP(3),
  "withdrawnByUserId" TEXT,
  "withdrawalAuthorityId" TEXT,
  "withdrawalPartyId" TEXT,
  "withdrawalEvidenceId" TEXT,
  "withdrawalEvidenceHash" TEXT,
  "withdrawalMode" TEXT,
  "withdrawalReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InstrumentDelegationAcceptance_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InstrumentDelegationAcceptance_delegatedAuthorityId_key" ON "InstrumentDelegationAcceptance" ("delegatedAuthorityId");

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_instrument_fk" FOREIGN KEY ("instrumentId") REFERENCES "InstitutionalInstrument" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_delegatedAuthority_fk" FOREIGN KEY ("instrumentId", "delegatedAuthorityId") REFERENCES "InstrumentAuthority" ("instrumentId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_holder_fk" FOREIGN KEY ("instrumentId", "holderPartyId") REFERENCES "InstrumentParty" ("instrumentId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_recipient_fk" FOREIGN KEY ("recipientUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_issuerAuthority_fk" FOREIGN KEY ("instrumentId", "issuerAuthorityId") REFERENCES "InstrumentAuthority" ("instrumentId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_issuerParty_fk" FOREIGN KEY ("instrumentId", "issuerPartyId") REFERENCES "InstrumentParty" ("instrumentId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_issuer_fk" FOREIGN KEY ("issuerUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_evidence_fk" FOREIGN KEY ("instrumentId", "evidenceId") REFERENCES "InstrumentEvidence" ("instrumentId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_acceptorAuthority_fk" FOREIGN KEY ("instrumentId", "acceptorAuthorityId") REFERENCES "InstrumentAuthority" ("instrumentId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_acceptorParty_fk" FOREIGN KEY ("instrumentId", "acceptorPartyId") REFERENCES "InstrumentParty" ("instrumentId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_acceptor_fk" FOREIGN KEY ("acceptedByUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_withdrawalAuthority_fk" FOREIGN KEY ("instrumentId", "withdrawalAuthorityId") REFERENCES "InstrumentAuthority" ("instrumentId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_withdrawalParty_fk" FOREIGN KEY ("instrumentId", "withdrawalPartyId") REFERENCES "InstrumentParty" ("instrumentId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_withdrawalActor_fk" FOREIGN KEY ("withdrawnByUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_withdrawalEvidence_fk" FOREIGN KEY ("instrumentId", "withdrawalEvidenceId") REFERENCES "InstrumentEvidence" ("instrumentId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX "ida_lookup_1_idx" ON "InstrumentDelegationAcceptance" ("instrumentId", "recipientUserId");

CREATE INDEX "ida_lookup_2_idx" ON "InstrumentDelegationAcceptance" ("instrumentId", "holderPartyId");

CREATE INDEX "ida_lookup_3_idx" ON "InstrumentDelegationAcceptance" ("issuerAuthorityId");

CREATE INDEX "ida_lookup_4_idx" ON "InstrumentDelegationAcceptance" ("acceptorAuthorityId");

CREATE INDEX "ida_lookup_5_idx" ON "InstrumentDelegationAcceptance" ("evidenceId");

CREATE INDEX "ida_lookup_6_idx" ON "InstrumentDelegationAcceptance" ("withdrawalAuthorityId");

CREATE INDEX "ida_lookup_7_idx" ON "InstrumentDelegationAcceptance" ("withdrawalEvidenceId");

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_contract_ck" CHECK ("contractVersion" = 1 AND "action" = 'ENTER_KOMAAS_CHAMBER' AND "resourceReference" = '/chambers/komaas' AND "capability" = 'VIEW' );

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_actor_ck" CHECK ("issuerUserId" <> "acceptedByUserId" AND "issuerAuthorityId" <> "acceptorAuthorityId" AND "delegatedAuthorityId" NOT IN ("issuerAuthorityId", "acceptorAuthorityId"));

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_chronology_ck" CHECK ("issuedAt" <= "acceptedAt" AND "acceptedAt" <= "effectiveAt" AND ("expiresAt" IS NULL OR "effectiveAt" < "expiresAt"));

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_hash_ck" CHECK ("evidenceContentHash" ~ '^[0-9a-f]{64}$' );

ALTER TABLE "InstrumentDelegationAcceptance" ADD CONSTRAINT "ida_withdrawal_ck" CHECK (("withdrawnAt" IS NULL AND "withdrawnByUserId" IS NULL AND "withdrawalAuthorityId" IS NULL AND "withdrawalPartyId" IS NULL AND "withdrawalEvidenceId" IS NULL AND "withdrawalEvidenceHash" IS NULL AND "withdrawalMode" IS NULL AND "withdrawalReason" IS NULL) OR ("withdrawnAt" IS NOT NULL AND "withdrawnByUserId" IS NOT NULL AND "withdrawalAuthorityId" IS NOT NULL AND "withdrawalPartyId" IS NOT NULL AND "withdrawalEvidenceId" IS NOT NULL AND "withdrawalEvidenceHash" IS NOT NULL AND "withdrawalMode" IS NOT NULL AND "withdrawalReason" IS NOT NULL AND "withdrawnAt" >= "acceptedAt" AND "withdrawalMode" IN ('INSTITUTIONAL', 'EMERGENCY_SECURITY') AND length(btrim("withdrawalReason")) > 0 AND "withdrawalEvidenceHash" ~ '^[0-9a-f]{64}$'));

CREATE FUNCTION ida_guard_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'IDA_DELETE_FORBIDDEN'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW."withdrawnAt" IS NOT NULL THEN RAISE EXCEPTION 'IDA_INSERT_WITHDRAWN'; END IF;
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['withdrawnAt', 'withdrawnByUserId', 'withdrawalAuthorityId', 'withdrawalPartyId', 'withdrawalEvidenceId', 'withdrawalEvidenceHash', 'withdrawalMode', 'withdrawalReason']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['withdrawnAt', 'withdrawnByUserId', 'withdrawalAuthorityId', 'withdrawalPartyId', 'withdrawalEvidenceId', 'withdrawalEvidenceHash', 'withdrawalMode', 'withdrawalReason']) THEN
    RAISE EXCEPTION 'IDA_ACCEPTANCE_IMMUTABLE';
  END IF;
  IF OLD."withdrawnAt" IS NOT NULL OR NEW."withdrawnAt" IS NULL THEN
    RAISE EXCEPTION 'IDA_WITHDRAWAL_TERMINAL';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER ida_guard_mutation_trg BEFORE INSERT OR UPDATE OR DELETE ON "InstrumentDelegationAcceptance" FOR EACH ROW EXECUTE FUNCTION ida_guard_mutation();
COMMIT;

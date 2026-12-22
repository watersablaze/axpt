-- Additive recipient authentication attribution.
-- No modification of canonical grant or publication authority semantics.

ALTER TABLE "RecipientEntranceChallenge"
    ADD COLUMN "institutionalGrantId" TEXT,
    ADD COLUMN "publicationAuthorityId" TEXT;

CREATE INDEX "RecipientEntranceChallenge_institutionalGrantId_idx"
    ON "RecipientEntranceChallenge"("institutionalGrantId");

CREATE INDEX "RecipientEntranceChallenge_publicationAuthorityId_idx"
    ON "RecipientEntranceChallenge"("publicationAuthorityId");

ALTER TABLE "RecipientEntranceChallenge"
    ADD CONSTRAINT "RecipientEntranceChallenge_institutionalGrantId_fkey"
    FOREIGN KEY ("institutionalGrantId")
    REFERENCES "InstitutionalAccessGrant"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "RecipientEntranceChallenge"
    ADD CONSTRAINT "RecipientEntranceChallenge_publicationAuthorityId_fkey"
    FOREIGN KEY ("publicationAuthorityId")
    REFERENCES "InstrumentAuthority"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT;

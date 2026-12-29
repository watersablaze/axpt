CREATE TABLE "RecipientEntranceRequestWindow" (
    "scope" TEXT NOT NULL,
    "subjectHash" TEXT NOT NULL,
    "windowStartedAt" TIMESTAMP(3) NOT NULL,
    "requestCount" INTEGER NOT NULL DEFAULT 1,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecipientEntranceRequestWindow_pkey"
        PRIMARY KEY (
            "scope",
            "subjectHash",
            "windowStartedAt"
        ),

    CONSTRAINT "RecipientEntranceRequestWindow_scope_check"
        CHECK ("scope" IN ('EMAIL', 'NETWORK')),

    CONSTRAINT "RecipientEntranceRequestWindow_hash_check"
        CHECK ("subjectHash" ~ '^[a-f0-9]{64}$'),

    CONSTRAINT "RecipientEntranceRequestWindow_count_check"
        CHECK ("requestCount" BETWEEN 1 AND 21),

    CONSTRAINT "RecipientEntranceRequestWindow_expiry_check"
        CHECK ("expiresAt" > "windowStartedAt")
);

CREATE INDEX "RecipientEntranceRequestWindow_expiresAt_idx"
    ON "RecipientEntranceRequestWindow"("expiresAt");

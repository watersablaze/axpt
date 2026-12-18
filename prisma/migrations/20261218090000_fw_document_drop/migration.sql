BEGIN;
CREATE TABLE "FrenchWardDropGrant" (
  "id" TEXT PRIMARY KEY,
  "recipientUserId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "recipientName" TEXT NOT NULL,
  "credentialHash" TEXT NOT NULL UNIQUE,
  "issuedByUserId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "revokedByUserId" TEXT REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK ("expiresAt" > "issuedAt"),
  CHECK (("revokedAt" IS NULL) = ("revokedByUserId" IS NULL))
);
CREATE INDEX "FrenchWardDropGrant_recipientUserId_expiresAt_idx" ON "FrenchWardDropGrant"("recipientUserId","expiresAt");

CREATE TABLE "FrenchWardDropFile" (
  "id" TEXT PRIMARY KEY,
  "grantId" TEXT NOT NULL REFERENCES "FrenchWardDropGrant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "originalName" TEXT NOT NULL,
  "mediaType" TEXT NOT NULL,
  "byteLength" INTEGER NOT NULL CHECK ("byteLength" BETWEEN 1 AND 262144000),
  "storageKey" TEXT NOT NULL UNIQUE,
  "context" TEXT,
  "notes" TEXT,
  "reservedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tokenExpiresAt" TIMESTAMP(3) NOT NULL,
  "receivedAt" TIMESTAMP(3),
  "sha256" TEXT,
  "etag" TEXT,
  "reconciledByUserId" TEXT REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "reviewedAt" TIMESTAMP(3),
  "reviewedByUserId" TEXT REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (("receivedAt" IS NULL AND "sha256" IS NULL AND "etag" IS NULL) OR
    ("receivedAt" IS NOT NULL AND "sha256" IS NOT NULL AND "sha256" ~ '^[a-f0-9]{64}$' AND "etag" IS NOT NULL)),
  CHECK ("reconciledByUserId" IS NULL OR "receivedAt" IS NOT NULL),
  CHECK (("reviewedAt" IS NULL AND "reviewedByUserId" IS NULL) OR
    ("reviewedAt" IS NOT NULL AND "reviewedByUserId" IS NOT NULL AND "receivedAt" IS NOT NULL))
);
CREATE INDEX "FrenchWardDropFile_grantId_reservedAt_idx" ON "FrenchWardDropFile"("grantId","reservedAt");
CREATE INDEX "FrenchWardDropFile_receivedAt_idx" ON "FrenchWardDropFile"("receivedAt");

COMMIT;

-- CreateEnum
CREATE TYPE "SessionAuthenticationMethod" AS ENUM ('LEGACY', 'INSTITUTIONAL_PIN', 'RECIPIENT_EMAIL_LINK');

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "authenticationMethod" "SessionAuthenticationMethod" NOT NULL DEFAULT 'LEGACY';

-- CreateTable
CREATE TABLE "RecipientEntranceChallenge" (
    "id" TEXT NOT NULL,
    "credentialHash" TEXT NOT NULL,
    "policy" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "sessionId" TEXT,

    CONSTRAINT "RecipientEntranceChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RecipientEntranceChallenge_credentialHash_key" ON "RecipientEntranceChallenge"("credentialHash");

-- CreateIndex
CREATE UNIQUE INDEX "RecipientEntranceChallenge_sessionId_key" ON "RecipientEntranceChallenge"("sessionId");

-- CreateIndex
CREATE INDEX "RecipientEntranceChallenge_userId_expiresAt_idx" ON "RecipientEntranceChallenge"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "RecipientEntranceChallenge_expiresAt_idx" ON "RecipientEntranceChallenge"("expiresAt");

-- AddForeignKey
ALTER TABLE "RecipientEntranceChallenge" ADD CONSTRAINT "RecipientEntranceChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipientEntranceChallenge" ADD CONSTRAINT "RecipientEntranceChallenge_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


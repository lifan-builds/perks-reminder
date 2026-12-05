-- Additive expand-only migration for CLI browser-approved auth sessions and Personal Access Tokens.

-- CreateEnum
CREATE TYPE "CliAuthStatus" AS ENUM ('PENDING', 'APPROVED', 'CONSUMED', 'EXPIRED', 'DENIED');

-- CreateTable
CREATE TABLE "PersonalAccessToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenPrefix" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY['ledger:read', 'ledger:write']::TEXT[],
    "lastUsedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonalAccessToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CliAuthSession" (
    "id" TEXT NOT NULL,
    "userCode" TEXT NOT NULL,
    "deviceCodeHash" TEXT NOT NULL,
    "clientName" TEXT NOT NULL,
    "status" "CliAuthStatus" NOT NULL DEFAULT 'PENDING',
    "userId" TEXT,
    "issuedTokenId" TEXT,
    "issuedTokenEncrypted" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "approvedAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CliAuthSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PersonalAccessToken_tokenHash_key" ON "PersonalAccessToken"("tokenHash");

-- CreateIndex
CREATE INDEX "PersonalAccessToken_userId_revokedAt_idx" ON "PersonalAccessToken"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "PersonalAccessToken_userId_createdAt_idx" ON "PersonalAccessToken"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CliAuthSession_userCode_key" ON "CliAuthSession"("userCode");

-- CreateIndex
CREATE UNIQUE INDEX "CliAuthSession_deviceCodeHash_key" ON "CliAuthSession"("deviceCodeHash");

-- CreateIndex
CREATE INDEX "CliAuthSession_status_expiresAt_idx" ON "CliAuthSession"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "CliAuthSession_userId_createdAt_idx" ON "CliAuthSession"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "PersonalAccessToken" ADD CONSTRAINT "PersonalAccessToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CliAuthSession" ADD CONSTRAINT "CliAuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

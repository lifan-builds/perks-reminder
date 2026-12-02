-- Additive migration for Household Multi-Player card labels and Statement Credit Reconciler claim idempotency.
ALTER TABLE "CreditCard" ADD COLUMN "playerLabel" TEXT;

CREATE TABLE "StatementCreditClaim" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "benefitStatusId" TEXT NOT NULL,
    "creditCardId" TEXT,
    "lineFingerprint" TEXT NOT NULL,
    "postedDate" TIMESTAMP(3),
    "description" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StatementCreditClaim_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "StatementCreditClaim_userId_idx" ON "StatementCreditClaim"("userId");

CREATE INDEX "StatementCreditClaim_benefitStatusId_idx" ON "StatementCreditClaim"("benefitStatusId");

CREATE UNIQUE INDEX "StatementCreditClaim_user_status_fingerprint_key" ON "StatementCreditClaim"("userId", "benefitStatusId", "lineFingerprint");

CREATE INDEX "CreditCard_userId_playerLabel_idx" ON "CreditCard"("userId", "playerLabel");

ALTER TABLE "StatementCreditClaim" ADD CONSTRAINT "StatementCreditClaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StatementCreditClaim" ADD CONSTRAINT "StatementCreditClaim_benefitStatusId_fkey" FOREIGN KEY ("benefitStatusId") REFERENCES "BenefitStatus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StatementCreditClaim" ADD CONSTRAINT "StatementCreditClaim_creditCardId_fkey" FOREIGN KEY ("creditCardId") REFERENCES "CreditCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;

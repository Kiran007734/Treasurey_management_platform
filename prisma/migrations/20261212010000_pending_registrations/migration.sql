CREATE TABLE "pending_registrations" (
    "id" TEXT PRIMARY KEY,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "stage" TEXT NOT NULL CHECK ("stage" IN ('personal','approval')),
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "pending_registrations_validUntil_idx" ON "pending_registrations"("validUntil");

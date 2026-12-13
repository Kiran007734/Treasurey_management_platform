DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "transactions"
    GROUP BY "organizationId", "referenceNumber"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot enforce transaction reference uniqueness: duplicate organization/reference pairs exist.';
  END IF;
END;
$migration$;

ALTER TABLE "transactions"
  ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "idempotencyPayloadHash" TEXT;

CREATE UNIQUE INDEX "transactions_organizationId_referenceNumber_key"
  ON "transactions"("organizationId", "referenceNumber");

CREATE UNIQUE INDEX "transactions_organizationId_idempotencyKey_key"
  ON "transactions"("organizationId", "idempotencyKey");

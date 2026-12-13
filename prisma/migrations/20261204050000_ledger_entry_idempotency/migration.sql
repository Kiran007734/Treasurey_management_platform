-- Prevent concurrent ledger writers from posting the same transaction twice.
-- This is additive and preserves all existing ledger rows.
CREATE UNIQUE INDEX "ledger_entries_organizationId_transactionId_key"
ON "ledger_entries"("organizationId", "transactionId");

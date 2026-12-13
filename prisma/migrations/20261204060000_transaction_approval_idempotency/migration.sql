-- Prevent concurrent approval writers from recording two decisions at one level.
-- This is additive and preserves all existing approval rows.
CREATE UNIQUE INDEX "transaction_approvals_transactionId_approvalLevel_key"
ON "transaction_approvals"("transactionId", "approvalLevel");

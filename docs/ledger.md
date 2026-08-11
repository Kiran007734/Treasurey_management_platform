# Ledger rules

`Transaction` is the business document; `LedgerEntry` is its posted financial effect. Ledger entries have no `updatedAt` or `deletedAt` and are written only through the ledger service. A correction creates a new reversal transaction linked by `TransactionReversal`; the original remains untouched.

Balances are derived from posted entries. `LedgerBalanceSnapshot` is an optimization and reconciliation checkpoint, never the source of truth.

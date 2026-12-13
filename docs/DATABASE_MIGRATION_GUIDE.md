# FLOW Treasury database migration guide

Better Auth is the sole current runtime identity provider. The additive migrations `20261203010000_add_better_auth` and `20261203020000_seed_better_auth_credentials` create and bridge the Better Auth tables; `20261203030000_provider_webhook_events` preserves generic provider-event history, and `20261203040000_clerk_organization_mapping` is retained only as a nullable legacy migration/schema record for historical data compatibility. The later `20261204050000_ledger_entry_idempotency` and `20261204060000_transaction_approval_idempotency` migrations add database uniqueness for financial posting and approval races. Existing users, memberships, grants, financial rows, and audit history are preserved; no password or identity ownership is guessed.

Before deployment, run `npm run db:validate` and `npx prisma migrate status`. For an existing database, inspect duplicate groups before applying the idempotency migrations; both queries must return zero rows:

```sql
SELECT "organizationId", "transactionId", COUNT(*)
FROM "ledger_entries"
GROUP BY "organizationId", "transactionId"
HAVING COUNT(*) > 1;

SELECT "transactionId", "approvalLevel", COUNT(*)
FROM "transaction_approvals"
GROUP BY "transactionId", "approvalLevel"
HAVING COUNT(*) > 1;
```

Resolve any duplicate history through a separately reviewed data-governance procedure before deployment; never delete records just to make a migration pass. Apply with `npx prisma migrate deploy`; never use `prisma migrate reset`, destructive `db push`, truncation, or ad-hoc deletes. Take a database backup and record the migration output. Roll back by restoring the backup or applying a separately reviewed forward migration; do not edit an applied migration.

Existing external identity values are retained only as nullable legacy data. Do not link a new account by email alone. Existing users must complete a verified password reset or another controlled identity-proofing procedure before access is enabled.

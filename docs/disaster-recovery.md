# Disaster recovery and backup guide

FLOW targets a one-hour recovery point objective and two-hour recovery time objective. Database, storage, and configuration backups must be encrypted, versioned, stored separately, and restore-tested.

1. Declare the incident and freeze destructive changes.
2. Restore PostgreSQL first using the managed provider’s point-in-time recovery or verified backup. Validate schema/migration version and audit/ledger integrity before reopening writes.
3. Restore private object storage versions/snapshots, then validate document hashes and quarantine state.
4. Restore integration/configuration secrets from the approved secret manager and rotate any credentials involved in the incident.
5. Bring the web and worker services up, confirm `/api/health/readiness`, run integrity checks, drain only safe queue work, and communicate status to affected organizations.

Test this procedure at least quarterly in a non-production recovery environment. Never treat a successful backup job as proof of recoverability without a restore verification.
